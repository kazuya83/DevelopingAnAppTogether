#!/bin/bash
# アプリから作られた Issue（ラベル from-app）を拾って、Claude に開発させ、プルリクエストを出してマージする。
# launchd（com.kazuya83.minna-issue-worker）から 1 分おきに呼ばれる。install.sh が入れる。
#
#   1) gh で「まだ誰も着手していない from-app の Issue」を探す（Claude は使わないのでトークン 0）
#   2) 無ければ終わる。あれば 1 件だけ「claude-working」ラベルを付けて着手の印にする
#      開発の前に、受付係の Claude（道具なし）が提案を判定し、攻撃・リポジトリへの操作・アプリの削除などは
#      「claude-rejected」を付けて閉じる
#   3) 作業用のリポジトリ（内蔵ディスク）を main の最新にして、claude -p に開発させる（ファイルの変更まで）
#   4) このスクリプトが確認（npm run check、変えてはいけない場所）→ コミット → プッシュ → PR 作成
#   5) Issue のラベルを「claude-pr-created」に変える。失敗したときは RETRY_DELAY 秒あけて自動でやり直し、
#      MAX_ATTEMPTS 回失敗したら「claude-failed」を付けて、メールで知らせる（~/.config/minna-issue-worker/mail.env）
#   6) 自動マージ：CI が通り、別の Claude のレビュー（読むだけ）が APPROVE なら、スクリプトがマージする
#      （マージすると本番にデプロイされる）。条件を満たさなければ PR を残して人に任せる
#
# 開発・レビューをする Claude には gh・git push・マージを許可しない。マージするのはこのスクリプトだけ。
set -u
export PATH="/opt/homebrew/bin:$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
[ -f "$HOME/.claude_token_env" ] && { set -a; . "$HOME/.claude_token_env"; set +a; }
export LANG=ja_JP.UTF-8

HERE="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=/dev/null
. "$HERE/config.sh"   # REPO, WORK_DIR, DAILY_LIMIT, CLAUDE_TIMEOUT を決める（install.sh が作る）
MAX_ATTEMPTS="${MAX_ATTEMPTS:-3}"   # 1 つの Issue を試す回数（1 回目を含む）。これを超えたら claude-failed にしてメールする
RETRY_DELAY="${RETRY_DELAY:-600}"   # 失敗してから、やり直すまでにあける秒数
MAIL_CONF="${MAIL_CONF:-$HOME/.config/minna-issue-worker/mail.env}"

SOURCE_LABEL="from-app"
WORKING_LABEL="claude-working"
DONE_LABEL="claude-pr-created"
FAILED_LABEL="claude-failed"
REJECTED_LABEL="claude-rejected"   # 受け付けない提案として閉じた印
HOLD_LABEL="claude-needs-review"   # PR に付ける。自動マージしなかった印

STATE="$HERE/state"
LOGS="$HERE/logs"
RETRY_DIR="$STATE/retry"   # Issue ごとに「失敗した回数 次に試してよい時刻（UNIX 秒）」を 1 行で持つ
mkdir -p "$STATE" "$LOGS" "$RETRY_DIR"
LOG="$LOGS/$(date +%F).log"
say() { echo "[$(date '+%F %T')] $*" >> "$LOG"; }

# --- 二重起動を防ぐ（開発は 1 分を超えることがよくある。3 時間より古いロックは止まった跡として消す） ---
LOCK="$STATE/.lock"
if ! mkdir "$LOCK" 2>/dev/null; then
  if [ -n "$(find "$LOCK" -maxdepth 0 -mmin +180 2>/dev/null)" ]; then rm -rf "$LOCK"; mkdir "$LOCK" || exit 1
  else exit 0; fi
fi
trap 'rm -rf "$LOCK"' EXIT

# 作業場所は内蔵ディスク（launchd から動くプログラムは、許可なしに外付けディスクを読めないため）。
# 空きが少ないときは、Issue に印を付ける前にやめる（次の回にまた試す）
FREE_MB=$(df -m "$HOME" | awk 'NR==2{print $4}')
if [ "${FREE_MB:-0}" -lt "$MIN_FREE_MB" ]; then say "ディスクの空きが ${FREE_MB}MB しかないので、着手しません"; exit 0; fi
if [ ! -d "$WORK_DIR/.git" ]; then
  say "作業用のリポジトリを $WORK_DIR に作ります"
  git clone -q "https://github.com/$REPO.git" "$WORK_DIR" >> "$LOG" 2>&1 || { say "clone に失敗"; rm -rf "$WORK_DIR"; exit 0; }
fi
git -C "$WORK_DIR" fetch -q origin main >> "$LOG" 2>&1 || { say "git fetch に失敗（着手しません）"; exit 0; }

# --- 1 日の上限 ---
TODAY_COUNT_FILE="$STATE/count-$(date +%F)"
COUNT=$(cat "$TODAY_COUNT_FILE" 2>/dev/null || echo 0)
# DAILY_LIMIT=0 は上限なし
[ "$DAILY_LIMIT" -gt 0 ] && [ "$COUNT" -ge "$DAILY_LIMIT" ] && exit 0
find "$STATE" -name 'count-*' -mtime +7 -delete 2>/dev/null

# --- 1) 未着手の Issue を探す（古い順に 1 件。失敗してやり直し待ちのものは、待ち時間が過ぎるまで飛ばす） ---
CANDIDATES=$(gh issue list -R "$REPO" --state open --label "$SOURCE_LABEL" --limit 50 \
  --json number,labels,createdAt \
  --jq "[.[] | select([.labels[].name] | (index(\"$WORKING_LABEL\") or index(\"$DONE_LABEL\") or index(\"$FAILED_LABEL\") or index(\"$REJECTED_LABEL\")) | not)] | sort_by(.createdAt) | .[].number" 2>>"$LOG")
NUMBER=""
NOW=$(date +%s)
for n in $CANDIDATES; do
  NEXT_AT=0
  [ -f "$RETRY_DIR/$n" ] && read -r _ NEXT_AT < "$RETRY_DIR/$n"
  [ "${NEXT_AT:-0}" -gt "$NOW" ] 2>/dev/null && continue
  NUMBER="$n"; break
done
[ -z "$NUMBER" ] && exit 0
RETRY_FILE="$RETRY_DIR/$NUMBER"
PREV_FAILS=0
[ -f "$RETRY_FILE" ] && read -r PREV_FAILS _ < "$RETRY_FILE"
case "$PREV_FAILS" in ''|*[!0-9]*) PREV_FAILS=0 ;; esac
ATTEMPT=$((PREV_FAILS + 1))

say "=== Issue #$NUMBER に着手します（${ATTEMPT}/${MAX_ATTEMPTS} 回目）"
echo $((COUNT + 1)) > "$TODAY_COUNT_FILE"
gh issue edit "$NUMBER" -R "$REPO" --add-label "$WORKING_LABEL" >> "$LOG" 2>&1

# メールで知らせる。設定（MAIL_CONF）は内蔵ディスクに置き、リポジトリには入れない（パスワードとアドレスを公開しないため）。
#   MAIL_TO=送り先  SMTP_USER=Gmail のアドレス  SMTP_PASS=Gmail のアプリパスワード
#   SMTP_URL=smtps://smtp.gmail.com:465（省略可）
# 送れなくても、開発の流れは止めない（ログに残すだけ）
send_mail() {  # $1 件名 $2 本文
  if [ ! -f "$MAIL_CONF" ]; then say "メールの設定（$MAIL_CONF）が無いので、メールは送りません"; return 0; fi
  (
    MAIL_TO="" SMTP_USER="" SMTP_PASS="" SMTP_URL=""
    # shellcheck source=/dev/null
    . "$MAIL_CONF"
    SMTP_URL="${SMTP_URL:-smtps://smtp.gmail.com:465}"
    if [ -z "$MAIL_TO" ] || [ -z "$SMTP_USER" ] || [ -z "$SMTP_PASS" ]; then
      say "メールの設定（MAIL_TO・SMTP_USER・SMTP_PASS）が足りないので、メールは送りません"; exit 0
    fi
    MSG="$STATE/mail.eml"
    {
      printf 'From: %s\r\n' "$SMTP_USER"
      printf 'To: %s\r\n' "$MAIL_TO"
      printf 'Subject: =?UTF-8?B?%s?=\r\n' "$(printf '%s' "$1" | base64 | tr -d '\n')"
      printf 'Date: %s\r\n' "$(LC_ALL=C date '+%a, %d %b %Y %H:%M:%S %z')"
      printf 'MIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n'
      printf '%s\n' "$2" | base64 | fold -w 76 | sed 's/$/\r/'
    } > "$MSG"
    # パスワードがコマンドラインに出ないよう、curl の設定は標準入力から渡す
    if printf 'user = "%s:%s"\n' "$SMTP_USER" "$SMTP_PASS" | \
      curl -sS --max-time 60 -K - --url "$SMTP_URL" --mail-from "$SMTP_USER" --mail-rcpt "$MAIL_TO" \
        --upload-file "$MSG" >> "$LOG" 2>&1; then
      say "メールを送りました: $1"
    else
      say "メールを送れませんでした: $1"
    fi
    rm -f "$MSG"
  )
}

# 失敗したとき。MAX_ATTEMPTS 回に満たなければ、RETRY_DELAY 秒あとにやり直す（claude-working を外すだけ）。
# 上限に届いたら claude-failed を付けてメールで知らせる。人がラベルを外せば、また 1 回目から試す
fail() {
  say "失敗（${ATTEMPT}/${MAX_ATTEMPTS} 回目）: $1"
  # 環境が壊れていて失敗したかもしれないので、次の回は依存パッケージを入れ直す
  rm -f "$STATE/npm-lock-hash"
  if [ "$ATTEMPT" -lt "$MAX_ATTEMPTS" ]; then
    echo "$ATTEMPT $(( $(date +%s) + RETRY_DELAY ))" > "$RETRY_FILE"
    gh issue edit "$NUMBER" -R "$REPO" --remove-label "$WORKING_LABEL" >> "$LOG" 2>&1
    gh issue comment "$NUMBER" -R "$REPO" --body "Mac の Claude が自動で開発しようとしましたが、うまくいきませんでした（$1）。${ATTEMPT}/${MAX_ATTEMPTS} 回目の失敗です。約 $(( (RETRY_DELAY + 59) / 60 )) 分後に自動でやり直します。" >> "$LOG" 2>&1
  else
    rm -f "$RETRY_FILE"
    gh issue edit "$NUMBER" -R "$REPO" --remove-label "$WORKING_LABEL" --add-label "$FAILED_LABEL" >> "$LOG" 2>&1
    gh issue comment "$NUMBER" -R "$REPO" --body "Mac の Claude が自動で開発しようとしましたが、${MAX_ATTEMPTS} 回試してもうまくいきませんでした（最後の理由: $1）。人が確認します。もう一度試すときは、ラベル ${FAILED_LABEL} を外してください。
<!-- dev-note -->" >> "$LOG" 2>&1
    send_mail "[みんなでアプリ開発] Issue #$NUMBER の自動開発が ${MAX_ATTEMPTS} 回失敗しました" "Mac の Claude（scripts/issue-worker）が Issue #$NUMBER を ${MAX_ATTEMPTS} 回開発しようとしましたが、うまくいきませんでした。

最後の理由: $1

Issue: https://github.com/$REPO/issues/$NUMBER
ログ: $LOG

ラベル ${FAILED_LABEL} を付けたので、自動では拾い直しません。確かめてから、ラベルを外すとまた 1 回目から試します。"
  fi
  exit 1
}

# --- 受付：開発に回してよい提案か、道具を持たない Claude に判定させる ---
gh issue view "$NUMBER" -R "$REPO" --json title,body > "$STATE/issue.json" 2>>"$LOG" || fail "Issue を読めない"
SPROMPT=$(node "$HERE/render-prompt.mjs" "$HERE/screen-prompt.md" "$STATE/issue.json" "$NUMBER") || fail "受付の指示を作れない"
say "受付の Claude を起動します"
caffeinate -i timeout 600 claude -p "$SPROMPT" \
  --permission-mode dontAsk \
  --allowedTools "" \
  --disallowedTools "Bash,Read,Edit,Write,Glob,Grep,WebFetch,WebSearch" \
  --setting-sources project \
  --strict-mcp-config \
  --output-format json \
  > "$STATE/screen-out.json" 2>>"$LOG" || fail "受付の判定が途中で終わりました"
SCREEN=$(node -e 'try{const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.stdout.write(String(j.result??""))}catch{}' "$STATE/screen-out.json")
echo "$SCREEN" >> "$LOG"
SFIRST=$(printf '%s\n' "$SCREEN" | grep -v '^```' | sed -n '/[^[:space:]]/{p;q;}')
if [ "$SFIRST" != "OK" ]; then
  REASON="${SFIRST#REJECT:}"
  [ -n "$REASON" ] && [ "$REASON" != "$SFIRST" ] || REASON=" 受け付けられない内容と判定しました"
  say "受け付けない提案として閉じます:$REASON"
  gh issue edit "$NUMBER" -R "$REPO" --remove-label "$WORKING_LABEL" --add-label "$REJECTED_LABEL" >> "$LOG" 2>&1
  gh issue comment "$NUMBER" -R "$REPO" --body "この提案は開発しません。理由:$REASON
（リポジトリの設定やルールを変えるもの、攻撃につながるもの、アプリやデータを消すものなどは受け付けていません。判定が間違っている場合は、管理者がラベル claude-rejected を外して開き直してください）
<!-- dev-note -->" >> "$LOG" 2>&1
  gh issue close "$NUMBER" -R "$REPO" --reason "not planned" >> "$LOG" 2>&1
  rm -f "$RETRY_FILE"
  exit 0
fi

# --- 2) 作業用のリポジトリを main の最新にする ---
BRANCH="issue/$NUMBER"
cd "$WORK_DIR" || fail "作業フォルダに入れない"
git reset -q --hard && git clean -qfd >> "$LOG" 2>&1
git checkout -q -B "$BRANCH" origin/main >> "$LOG" 2>&1 || fail "ブランチの作成に失敗"

# 依存パッケージは package-lock.json が変わったときだけ入れ直す
LOCK_HASH=$(shasum package-lock.json | cut -d' ' -f1)
if [ "$(cat "$STATE/npm-lock-hash" 2>/dev/null)" != "$LOCK_HASH" ] || [ ! -d node_modules ]; then
  say "npm ci を実行します"
  npm ci >> "$LOG" 2>&1 || fail "npm ci に失敗"
  echo "$LOCK_HASH" > "$STATE/npm-lock-hash"
fi

# --- 3) Claude に開発させる ---
PROMPT=$(node "$HERE/render-prompt.mjs" "$HERE/prompt.md" "$STATE/issue.json" "$NUMBER") || fail "プロンプトを作れない"

ALLOWED="Read,Edit,Write,Glob,Grep,Bash(npm run check),Bash(npm run typecheck),Bash(git status),Bash(git diff:*),Bash(git log:*)"
say "Claude を起動します"
caffeinate -i timeout "$CLAUDE_TIMEOUT" claude -p "$PROMPT" \
  --permission-mode dontAsk \
  --allowedTools "$ALLOWED" \
  --disallowedTools "WebFetch,WebSearch,Bash(gh:*),Bash(git push:*),Bash(curl:*)" \
  --setting-sources project \
  --strict-mcp-config \
  --output-format json \
  > "$STATE/claude-out.json" 2>>"$LOG"
RC=$?
say "Claude が終わりました（code ${RC}）"
RESULT=$(node -e 'try{const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.stdout.write(String(j.result??""))}catch{}' "$STATE/claude-out.json")
echo "$RESULT" >> "$LOG"
[ $RC -eq 0 ] || fail "Claude が途中で終わりました（code ${RC}）"

FIRST=$(printf '%s\n' "$RESULT" | sed -n '/[^[:space:]]/{p;q;}' | sed 's/^```.*//')
case "$FIRST" in
  SKIP:*)
    say "Claude は変更しませんでした: $FIRST"
    gh issue edit "$NUMBER" -R "$REPO" --remove-label "$WORKING_LABEL" --add-label "$FAILED_LABEL" >> "$LOG" 2>&1
    gh issue comment "$NUMBER" -R "$REPO" --body "Mac の Claude は、この提案ではコードを変えませんでした。理由: ${FIRST#SKIP:}
<!-- dev-note -->" >> "$LOG" 2>&1
    rm -f "$RETRY_FILE"
    exit 0 ;;
esac

# --- 4) 確認してから、コミット・プッシュ・PR ---
git add -A
CHANGED=$(git diff --cached --name-only)
[ -n "$CHANGED" ] || fail "変更がありませんでした"
# 土台の仕組み（ユーザ管理・投稿・Issue 化のルール）はサーバ（src/）・DB（migrations/）・ログインまわりの JS にあるので、
# Issue からの変更では触らせない
FORBIDDEN=$(printf '%s\n' "$CHANGED" | grep -E '^(\.github/|scripts/|ios/|src/|migrations/|public/js/(api|app|webauthn)\.js$|wrangler\.jsonc$|package(-lock)?\.json$|\.dev\.vars)' || true)
[ -z "$FORBIDDEN" ] || fail "変えてはいけないファイルが変わっていました: $(echo $FORBIDDEN)"
# 通らなかったら、依存パッケージが壊れている（workerd のバイナリが読めないなど）ことがあるので、
# node_modules を入れ直して 1 回だけ確かめ直す
if ! npm run check >> "$LOG" 2>&1; then
  say "npm run check が通らないので、依存パッケージを入れ直して確かめ直します"
  rm -rf node_modules
  npm ci >> "$LOG" 2>&1 || fail "npm ci に失敗"
  echo "$LOCK_HASH" > "$STATE/npm-lock-hash"
  npm run check >> "$LOG" 2>&1 || fail "npm run check が通りませんでした"
fi

TITLE=$(node -e '
  const r=process.argv[1].replace(/^\s*```[^\n]*\n/,"").replace(/\n```\s*$/,"");
  const m=r.match(/^\s*TITLE:\s*(.+)$/m); process.stdout.write((m?m[1].trim():"").slice(0,200));' "$RESULT")
BODY=$(node -e '
  const r=process.argv[1].replace(/^\s*```[^\n]*\n/,"").replace(/\n```\s*$/,"");
  process.stdout.write(r.replace(/^\s*TITLE:.*\n?/m,"").trim());' "$RESULT")
[ -n "$TITLE" ] || TITLE="Issue #$NUMBER の提案を実装"

git -c user.name="$GIT_NAME" -c user.email="$GIT_EMAIL" commit -q -m "$TITLE" -m "Issue #$NUMBER の提案を、Mac の Claude が自動で実装しました。" >> "$LOG" 2>&1 || fail "コミットに失敗"
git -c credential.helper= -c credential.helper='!gh auth git-credential' push -q -f origin "$BRANCH" >> "$LOG" 2>&1 || fail "プッシュに失敗"

PR_BODY="$BODY

---
Closes #$NUMBER

アプリの議論から作られた Issue を、Mac の Claude（scripts/issue-worker）が自動で実装しました。CI が通り、自動レビューで問題がなければ自動でマージします。"
PR_URL=$(gh pr create -R "$REPO" --base main --head "$BRANCH" --title "$TITLE" --body "$PR_BODY" 2>>"$LOG") || fail "PR の作成に失敗"
say "PR を作りました: $PR_URL"
rm -f "$RETRY_FILE"

# --- 5) Issue に印を付ける ---
gh issue edit "$NUMBER" -R "$REPO" --remove-label "$WORKING_LABEL" --add-label "$DONE_LABEL" >> "$LOG" 2>&1
gh issue comment "$NUMBER" -R "$REPO" --body "Mac の Claude が実装して、プルリクエストを作りました: $PR_URL" >> "$LOG" 2>&1

# --- 6) 自動マージ（条件を満たさなければ PR を残して人に任せる） ---
hold() {
  say "自動マージしません: $1"
  gh pr comment "$PR_URL" -R "$REPO" --body "自動マージはしませんでした（$1）。人が確認してマージしてください。" >> "$LOG" 2>&1
  gh pr edit "$PR_URL" -R "$REPO" --add-label "$HOLD_LABEL" >> "$LOG" 2>&1
  exit 0
}

# CI（check）の結果を待つ。PR を作った直後はチェックがまだ登録されていないことがある
# （登録前は「no checks reported」で成功扱いになるので、check ジョブの行が出るまで待つ）
CHECK_FOUND=""
for _ in $(seq 1 30); do
  if gh pr checks "$PR_URL" -R "$REPO" 2>/dev/null | grep -q "^check"$'\t'; then CHECK_FOUND=1; break; fi
  sleep 20
done
[ -n "$CHECK_FOUND" ] || hold "CI が始まらなかったため"
timeout 1800 gh pr checks "$PR_URL" -R "$REPO" --watch --interval 20 --fail-fast >> "$LOG" 2>&1 || hold "CI が通らなかったため"

# 別の Claude に、読むだけの権限でレビューさせる
git diff origin/main...HEAD > "$STATE/pr.diff"
[ "$(wc -c < "$STATE/pr.diff")" -le 300000 ] || hold "差分が大きすぎて自動レビューできないため"
RPROMPT=$(node "$HERE/render-prompt.mjs" "$HERE/review-prompt.md" "$STATE/issue.json" "$NUMBER" "$STATE/pr.diff") || hold "レビューの指示を作れないため"
say "レビューの Claude を起動します"
caffeinate -i timeout 1200 claude -p "$RPROMPT" \
  --permission-mode dontAsk \
  --allowedTools "Read,Glob,Grep" \
  --disallowedTools "Bash,Edit,Write,WebFetch,WebSearch" \
  --setting-sources project \
  --strict-mcp-config \
  --output-format json \
  > "$STATE/review-out.json" 2>>"$LOG" || hold "自動レビューが途中で終わったため"
VERDICT=$(node -e 'try{const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.stdout.write(String(j.result??""))}catch{}' "$STATE/review-out.json")
echo "$VERDICT" >> "$LOG"
VFIRST=$(printf '%s\n' "$VERDICT" | grep -v '^```' | sed -n '/[^[:space:]]/{p;q;}')
[ "$VFIRST" = "APPROVE" ] || hold "自動レビューが承認しなかったため: ${VFIRST#REJECT:}"

# レビューのあとに main やブランチが動いていたらやめる（レビューした差分と同じものだけをマージする）
HEAD_SHA=$(git rev-parse HEAD)
gh pr merge "$PR_URL" -R "$REPO" --merge --delete-branch --match-head-commit "$HEAD_SHA" >> "$LOG" 2>&1 || hold "マージできなかったため"
say "マージしました: $PR_URL"
exit 0
