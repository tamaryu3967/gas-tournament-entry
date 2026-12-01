/**
 * フォームが送信されたときに動く（setup() で登録したトリガーから呼ばれる）。
 * 受付番号を振って「エントリー一覧」に記録し、代表者にメールを送る。
 * すでに受付済みのエントリーとチーム名かメールアドレスが同じなら「重複」として記録する。
 * @param {GoogleAppsScript.Events.SheetsOnFormSubmit} e フォーム送信イベント
 */
function onEntrySubmit(e) {
  const entry = readEntry_(e.namedValues);
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.ENTRY_SHEET_NAME);

  // 同時に送信されても受付番号が重ならず、重複も見逃さないよう、
  // 「重複チェック → 採番 → 記録」はロックの中でまとめて行う
  const lock = LockService.getScriptLock();
  lock.waitLock(30 * 1000); // 最大30秒待つ
  let row;
  let duplicate;
  try {
    duplicate = findDuplicate_(sheet, entry);
    entry.id = nextEntryId_(sheet);

    sheet.appendRow([
      entry.id,
      entry.submittedAt,
      asText_(entry.teamName),
      asText_(entry.leaderName),
      asText_(entry.email),
      asText_(entry.discordId),
      asText_(entry.members),
      asText_(entry.note),
      duplicate ? STATUS.DUPLICATE : STATUS.ACCEPTED,
      '未送信',
    ]);
    row = sheet.getLastRow();
  } finally {
    lock.releaseLock();
  }

  let mailStatus;
  if (duplicate) {
    // 重複の理由はセルのメモに残す（「状態」セルにマウスを乗せると見える）
    const statusCell = sheet.getRange(row, ENTRY_HEADERS.indexOf('状態') + 1);
    statusCell.setNote(`${duplicate.id} と${duplicate.reason}が重複`);
    mailStatus = sendDuplicateMail_(entry, duplicate);
  } else {
    mailStatus = sendConfirmationMail_(entry);
  }
  sheet.getRange(row, ENTRY_HEADERS.indexOf('確認メール') + 1).setValue(mailStatus);
}

/**
 * 受付済みのエントリーの中から、チーム名かメールアドレスが同じものを探す。
 * 見つかれば { id: 受付番号, reason: 'チーム名' または 'メールアドレス' }、なければ null を返す。
 */
function findDuplicate_(sheet, entry) {
  const col = (header) => ENTRY_HEADERS.indexOf(header);
  // getValues() は2次元配列（行の配列）を返す。slice(1) で見出し行を除く
  const rows = sheet.getDataRange().getValues().slice(1);
  const teamKey = normalize_(entry.teamName);
  const emailKey = normalize_(entry.email);

  for (const r of rows) {
    if (r[col('状態')] !== STATUS.ACCEPTED) {
      continue; // 重複として記録した行は比べない
    }
    if (normalize_(r[col('チーム名')]) === teamKey) {
      return { id: r[col('受付番号')], reason: 'チーム名' };
    }
    if (normalize_(r[col('メールアドレス')]) === emailKey) {
      return { id: r[col('受付番号')], reason: 'メールアドレス' };
    }
  }
  return null;
}

/**
 * 比べるための形にそろえる。
 * NFKC で全角英数を半角に（「ＫＡＴ」→「KAT」）、小文字にして、前後の空白を除く。
 */
function normalize_(value) {
  return String(value).normalize('NFKC').toLowerCase().trim();
}

/**
 * 次の受付番号（E-002 など）を返す。
 * 最後に使った番号をスクリプト プロパティに保存するので、行を削除しても番号は再利用されない（欠番になる）。
 */
function nextEntryId_(sheet) {
  const props = PropertiesService.getScriptProperties();
  const saved = props.getProperty('LAST_ENTRY_NO');
  // まだ保存されていなければ、今のシートの件数（見出しを除いた行数）から始める
  const last = saved === null ? sheet.getLastRow() - 1 : Number(saved);
  const next = last + 1;
  props.setProperty('LAST_ENTRY_NO', String(next));
  return CONFIG.ENTRY_ID_PREFIX + String(next).padStart(3, '0');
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
  return sendMail_(entry, subject, body);
}

/** 重複のお知らせメールを送る。結果（'送信済' / '送信失敗'）を返す。 */
function sendDuplicateMail_(entry, duplicate) {
  const subject = `【${CONFIG.TOURNAMENT_NAME}】エントリーが重複しています（${entry.id}）`;
  const body = [
    `${entry.leaderName} 様`,
    '',
    `${CONFIG.TOURNAMENT_NAME} へのエントリーを送信いただきましたが、`,
    `すでに受け付けているエントリー（受付番号：${duplicate.id}）と${duplicate.reason}が同じため、`,
    '今回の送信は「重複」として扱いました。',
    '',
    `今回の受付番号：${entry.id}`,
    `チーム名：${entry.teamName}`,
    '',
    '内容を変更したい場合や、別のチームとしてエントリーしたい場合は、このメールに返信してお知らせください。',
    '',
    CONFIG.ORGANIZER_NAME,
  ].join('\n');
  return sendMail_(entry, subject, body);
}

/** メールを送り、結果（'送信済' / '送信失敗'）を返す。 */
function sendMail_(entry, subject, body) {
  try {
    MailApp.sendEmail(entry.email, subject, body, { name: CONFIG.ORGANIZER_NAME });
    return '送信済';
  } catch (err) {
    console.error(`メールの送信に失敗しました（${entry.id}）: ${err}`);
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
