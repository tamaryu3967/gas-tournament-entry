/**
 * 大会エントリー管理の設定。
 * 大会ごとに変える値はここにまとめる。
 */
const CONFIG = {
  TOURNAMENT_NAME: 'サンプル杯 5v5 大会',
  ORGANIZER_NAME: 'サンプル杯 運営', // 確認メールの差出人名
  ENTRY_SHEET_NAME: 'エントリー一覧',
  ENTRY_ID_PREFIX: 'E-',

  // 定員（受付済のチーム数）。超えた分は「キャンセル待ち」になる
  CAPACITY: 16,
  // 締め切り日時（日本時間）。変えたら scheduleDeadline() を実行し直す
  DEADLINE: '2026-12-20T23:59:00+09:00',

  // フォームの質問文。setup() でフォームを作るときと、回答を読むときの両方で使う。
  QUESTIONS: {
    TEAM_NAME: 'チーム名',
    LEADER_NAME: '代表者名',
    EMAIL: 'メールアドレス',
    DISCORD_ID: '代表者のDiscord ID',
    MEMBERS: 'メンバー名（代表者を除く・1行に1人）',
    NOTE: '備考',
  },
};

// 「状態」列に入る値
const STATUS = {
  ACCEPTED: '受付済',
  DUPLICATE: '重複',
  WAITLIST: 'キャンセル待ち',
  LATE: '締切後',
};

// 「エントリー一覧」シートの見出し（列の並び順）
const ENTRY_HEADERS = [
  '受付番号',
  '受付日時',
  'チーム名',
  '代表者名',
  'メールアドレス',
  'Discord ID',
  'メンバー',
  '備考',
  '状態',
  '確認メール',
];
