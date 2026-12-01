/**
 * フォームが送信されたときに動く（setup() で登録したトリガーから呼ばれる）。
 * 受付番号を振って「エントリー一覧」に記録し、代表者に確認メールを送る。
 * @param {GoogleAppsScript.Events.SheetsOnFormSubmit} e フォーム送信イベント
 */
function onEntrySubmit(e) {
  const entry = readEntry_(e.namedValues);
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.ENTRY_SHEET_NAME);

  // 同時に送信されても受付番号が重ならないよう、採番と記録はロックの中で行う
  const lock = LockService.getScriptLock();
  lock.waitLock(30 * 1000); // 最大30秒待つ
  let row;
  try {
    // 1行目は見出しなので「最終行の番号」＝「これまでの件数 + 1」になる
    const number = sheet.getLastRow();
    entry.id = CONFIG.ENTRY_ID_PREFIX + String(number).padStart(3, '0');

    sheet.appendRow([
      entry.id,
      entry.submittedAt,
      asText_(entry.teamName),
      asText_(entry.leaderName),
      asText_(entry.email),
      asText_(entry.discordId),
      asText_(entry.members),
      asText_(entry.note),
      '受付済',
      '未送信',
    ]);
    row = sheet.getLastRow();
  } finally {
    lock.releaseLock();
  }

  const mailStatus = sendConfirmationMail_(entry);
  sheet.getRange(row, ENTRY_HEADERS.indexOf('確認メール') + 1).setValue(mailStatus);
}

/**
 * フォームの回答をオブジェクトにまとめる。
 * namedValues は { 質問文: [回答] } の形で、未回答の項目は [''] になる。
 */
function readEntry_(namedValues) {
  const q = CONFIG.QUESTIONS;
  const get = (title) => (namedValues[title] || [''])[0].trim();
  return {
    id: '', // 採番後に入れる
    submittedAt: new Date(),
    teamName: get(q.TEAM_NAME),
    leaderName: get(q.LEADER_NAME),
    email: get(q.EMAIL),
    discordId: get(q.DISCORD_ID),
    members: get(q.MEMBERS),
    note: get(q.NOTE),
  };
}

/** 受付確認メールを送る。結果（'送信済' / '送信失敗'）を返す。 */
function sendConfirmationMail_(entry) {
  const subject = `【${CONFIG.TOURNAMENT_NAME}】エントリー受付のお知らせ（${entry.id}）`;
  const body = [
    `${entry.leaderName} 様`,
    '',
    `${CONFIG.TOURNAMENT_NAME} へのエントリーを受け付けました。`,
    '',
    `受付番号：${entry.id}`,
    `チーム名：${entry.teamName}`,
    `代表者のDiscord ID：${entry.discordId}`,
    'メンバー：',
    entry.members,
    '',
    '内容に誤りがある場合は、このメールに返信してお知らせください。',
    '',
    CONFIG.ORGANIZER_NAME,
  ].join('\n');

  try {
    MailApp.sendEmail(entry.email, subject, body, { name: CONFIG.ORGANIZER_NAME });
    return '送信済';
  } catch (err) {
    console.error(`確認メールの送信に失敗しました（${entry.id}）: ${err}`);
    return '送信失敗';
  }
}

/**
 * フォームの入力をシートに書くときに、先頭に ' を付けて「ただの文字列」として扱わせる。
 *   - 「=」で始まる入力が数式として実行されるのを防ぐ（数式インジェクション対策）
 *   - 長い数字（DiscordのユーザーIDなど）が数値に変換されて桁が崩れるのを防ぐ
 * ' はシート上には表示されない。
 */
function asText_(value) {
  return value === '' ? '' : "'" + value;
}
