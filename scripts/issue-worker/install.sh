#!/bin/bash
# Issue を拾う仕組みを、この Mac に入れる（入れ直すときも同じコマンド）。
#   scripts/issue-worker/install.sh
# worker.sh などを ~/.local/share/minna-issue-worker にコピーし、launchd に 1 分おきの実行を登録する。
# リポジトリの scripts/issue-worker を変えたら、もう一度実行してコピーを新しくすること。
set -eu
export PATH="/opt/homebrew/bin:$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="${REPO:-kazuya83/DevelopingAnAppTogether}"
INSTALL_DIR="$HOME/.local/share/minna-issue-worker"
LABEL="com.kazuya83.minna-issue-worker"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
INTERVAL="${INTERVAL:-60}"           # 秒。1 分おき（Issue が無いときは gh で確かめるだけ）
DAILY_LIMIT="${DAILY_LIMIT:-0}"      # 1 日に着手する Issue の上限（0 は上限なし）
CLAUDE_TIMEOUT="${CLAUDE_TIMEOUT:-3600}"  # 1 件の開発にかけてよい秒数
# 作業用のリポジトリ。内蔵ディスクに置く（launchd から動くプログラムは、許可なしに外付けディスクを読めない）
WORK_DIR="${WORK_DIR:-$HOME/work/minna-issue-worker}"
MIN_FREE_MB="${MIN_FREE_MB:-1500}"     # 内蔵ディスクの空きがこれより少ないときは着手しない
MAX_ATTEMPTS="${MAX_ATTEMPTS:-3}"      # 1 つの Issue を試す回数（1 回目を含む）。全部失敗したら claude-failed にしてメールする
RETRY_DELAY="${RETRY_DELAY:-600}"      # 失敗してから、やり直すまでにあける秒数
# 失敗の報告メールの設定。リポジトリには入れない（アドレスとパスワードを公開しないため）
MAIL_CONF="$HOME/.config/minna-issue-worker/mail.env"
NOTIFY_EMAIL="${NOTIFY_EMAIL:-}"       # 初めて入れるときだけ使う。送り先（Gmail ならアプリパスワードを作る本人のアドレスでよい）

# コミットの作者。このリポジトリの main の最新コミットの作者（GitHub の noreply アドレス）を使う
GIT_NAME="${GIT_NAME:-$(git -C "$HERE" log -1 --format=%an origin/main)}"
GIT_EMAIL="${GIT_EMAIL:-$(git -C "$HERE" log -1 --format=%ae origin/main)}"

mkdir -p "$INSTALL_DIR"
# 動いている最中の worker.sh を上書きすると、bash が途中から壊れた中身を読むので、別名でコピーしてから入れ替える
for f in worker.sh prompt.md review-prompt.md screen-prompt.md render-prompt.mjs; do
  cp "$HERE/$f" "$INSTALL_DIR/.$f.new" && mv -f "$INSTALL_DIR/.$f.new" "$INSTALL_DIR/$f"
done
chmod +x "$INSTALL_DIR/worker.sh"
cat > "$INSTALL_DIR/config.sh" <<CONF
REPO="$REPO"
WORK_DIR="$WORK_DIR"
MIN_FREE_MB=$MIN_FREE_MB
GIT_NAME="$GIT_NAME"
GIT_EMAIL="$GIT_EMAIL"
DAILY_LIMIT=$DAILY_LIMIT
CLAUDE_TIMEOUT=$CLAUDE_TIMEOUT
MAX_ATTEMPTS=$MAX_ATTEMPTS
RETRY_DELAY=$RETRY_DELAY
MAIL_CONF="$MAIL_CONF"
CONF

# メールの設定のひな形（既にあれば触らない）。SMTP_PASS に Gmail のアプリパスワードを入れると送れるようになる
if [ ! -f "$MAIL_CONF" ]; then
  mkdir -p "$(dirname "$MAIL_CONF")"
  ( umask 077; cat > "$MAIL_CONF" <<MAIL
# Issue の自動開発が上限まで失敗したときに送るメールの設定（worker.sh が読む）
# Gmail で送るときは、Google アカウントの「アプリ パスワード」を作って SMTP_PASS に入れる
MAIL_TO="$NOTIFY_EMAIL"
SMTP_USER="$NOTIFY_EMAIL"
SMTP_PASS=""
SMTP_URL="smtps://smtp.gmail.com:465"
MAIL
  )
  echo "メールの設定のひな形を作りました: $MAIL_CONF（SMTP_PASS を入れるとメールが届きます）"
fi

# ラベル（既にあれば何もしない）
gh label create claude-working    -R "$REPO" --color FBCA04 --description "Mac の Claude が開発中" 2>/dev/null || true
gh label create claude-pr-created -R "$REPO" --color 0E8A16 --description "Mac の Claude が PR を作った" 2>/dev/null || true
gh label create claude-failed     -R "$REPO" --color 5319E7 --description "Mac の Claude が開発できなかった（人が確認）" 2>/dev/null || true
gh label create claude-needs-review -R "$REPO" --color D93F0B --description "自動マージしなかった PR（人が確認）" 2>/dev/null || true
gh label create claude-rejected   -R "$REPO" --color 000000 --description "受け付けない提案として閉じた" 2>/dev/null || true

cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$INSTALL_DIR/worker.sh</string></array>
  <key>StartInterval</key><integer>$INTERVAL</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$INSTALL_DIR/logs/launchd.out</string>
  <key>StandardErrorPath</key><string>$INSTALL_DIR/logs/launchd.err</string>
</dict>
</plist>
PL
mkdir -p "$INSTALL_DIR/logs"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
LIMIT_TEXT="なし"; [ "$DAILY_LIMIT" -gt 0 ] && LIMIT_TEXT="${DAILY_LIMIT} 件"
echo "入れました: ${LABEL}（${INTERVAL} 秒おき、1 日の上限 ${LIMIT_TEXT}、失敗したら ${RETRY_DELAY} 秒あけて ${MAX_ATTEMPTS} 回まで試す）"
echo "ログ: $INSTALL_DIR/logs/"
