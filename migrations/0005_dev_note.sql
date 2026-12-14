-- 保留（pending）・見送り（declined）になった理由。Issue に付いた Mac の Claude のコメントから cron が取り込む
--   dev_note:    理由の文章（提案のページに表示する）
--   dev_note_at: 理由を取り込んだときの Issue の updated_at（これより Issue が新しくなったら取り込み直す）
ALTER TABLE proposals ADD COLUMN dev_note TEXT;
ALTER TABLE proposals ADD COLUMN dev_note_at INTEGER;
