/**
 * フォームが送信されたときに動く（setup() で登録したトリガーから呼ばれる）。
 * 受付番号を振り、状態（受付済・重複・キャンセル待ち・締切後）を判定して
 * 「エントリー一覧」に記録し、代表者に状態に合ったメールを送る。
 * @param {GoogleAppsScript.Events.SheetsOnFormSubmit} e フォーム送信イベント
 */
function onEntrySubmit(e) {
  const entry = readEntry_(e.namedValues);
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.ENTRY_SHEET_NAME);

  // 同時に送信されても受付番号や定員の数え方がずれないよう、
  // 「判定 → 採番 → 記録」はロックの中でまとめて行う
  const lock = LockService.getScriptLock();
  lock.waitLock(30 * 1000); // 最大30秒待つ
  let row;
  let result;
  try {
    const rows = getEntryRows_(sheet);
    result = judgeEntry_(rows, entry);
    // 今回の分も含めた受付済のチーム数（Discord 通知で使う）
    result.acceptedCount =
      countStatus_(rows, STATUS.ACCEPTED) + (result.status === STATUS.ACCEPTED ? 1 : 0);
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
      result.status,
      '未送信',
    ]);
    row = sheet.getLastRow();
  } finally {
    lock.releaseLock();
  }

  // 理由はセルのメモに残す（「状態」セルにマウスを乗せると見える）
  if (result.note) {
    sheet.getRange(row, ENTRY_HEADERS.indexOf('状態') + 1).setNote(result.note);
  }
  const mailStatus = sendResultMail_(entry, result);
  sheet.getRange(row, ENTRY_HEADERS.indexOf('確認メール') + 1).setValue(mailStatus);

  notifyEntry_(entry, result);
}

/** 「エントリー一覧」のデータ行を2次元配列（行の配列）で返す。 */
function getEntryRows_(sheet) {
  // getValues() は見出し行も含むので、slice(1) で1行目を除く
  return sheet.getDataRange().getValues().slice(1);
}

/**
 * エントリーの状態を判定する。上から順に調べ、最初に当てはまったものに決まる。
 *   1. 締め切りを過ぎている → 締切後
 *   2. チーム名かメールアドレスが同じエントリーがある → 重複
 *   3. 受付済のチームが定員に達している → キャンセル待ち
 *   4. どれでもない → 受付済
 * 戻り値は { status, note, duplicate, waitlistNo } のうち必要なものを入れたオブジェクト。
 */
function judgeEntry_(rows, entry) {
  if (entry.submittedAt > new Date(CONFIG.DEADLINE)) {
    return { status: STATUS.LATE, note: '締め切り後に届いた送信' };
  }

  const duplicate = findDuplicate_(rows, entry);
  if (duplicate) {
    return {
      status: STATUS.DUPLICATE,
      note: `${duplicate.id} と${duplicate.reason}が重複`,
      duplicate: duplicate,
    };
  }

  if (countStatus_(rows, STATUS.ACCEPTED) >= CONFIG.CAPACITY) {
    const waitlistNo = countStatus_(rows, STATUS.WAITLIST) + 1;
    return {
      status: STATUS.WAITLIST,
      note: `キャンセル待ち ${waitlistNo} 番目`,
      waitlistNo: waitlistNo,
    };
  }

  return { status: STATUS.ACCEPTED };
}

/**
 * 受付済・キャンセル待ちのエントリーの中から、チーム名かメールアドレスが同じものを探す。
 * 見つかれば { id: 受付番号, reason: 'チーム名' または 'メールアドレス' }、なければ null を返す。
 */
function findDuplicate_(rows, entry) {
  const col = (header) => ENTRY_HEADERS.indexOf(header);
  const teamKey = normalize_(entry.teamName);
  const emailKey = normalize_(entry.email);

  for (const r of rows) {
    const status = r[col('状態')];
    if (status !== STATUS.ACCEPTED && status !== STATUS.WAITLIST) {
      continue; // 重複・締切後として記録した行は比べない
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

/** 「状態」列が status の行を数える。 */
function countStatus_(rows, status) {
  const col = ENTRY_HEADERS.indexOf('状態');
  return rows.filter((r) => r[col] === status).length;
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

/**
 * フォームの入力をシートに書くときに、先頭に ' を付けて「ただの文字列」として扱わせる。
 *   - 「=」で始まる入力が数式として実行されるのを防ぐ（数式インジェクション対策）
 *   - 長い数字（DiscordのユーザーIDなど）が数値に変換されて桁が崩れるのを防ぐ
 * ' はシート上には表示されない。
 */
function asText_(value) {
  return value === '' ? '' : "'" + value;
}
