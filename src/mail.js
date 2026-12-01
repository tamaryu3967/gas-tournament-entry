/**
 * 判定結果（result.status）に合ったメールを送る。結果（'送信済' / '送信失敗'）を返す。
 */
function sendResultMail_(entry, result) {
  switch (result.status) {
    case STATUS.ACCEPTED:
      return sendConfirmationMail_(entry);
    case STATUS.DUPLICATE:
      return sendDuplicateMail_(entry, result.duplicate);
    case STATUS.WAITLIST:
      return sendWaitlistMail_(entry, result.waitlistNo);
    case STATUS.LATE:
      return sendLateMail_(entry);
    default:
      throw new Error('知らない状態です: ' + result.status);
  }
}

/** 受付確認メール */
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

/** 重複のお知らせメール */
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

/** キャンセル待ちのお知らせメール */
function sendWaitlistMail_(entry, waitlistNo) {
  const subject = `【${CONFIG.TOURNAMENT_NAME}】キャンセル待ちで受け付けました（${entry.id}）`;
  const body = [
    `${entry.leaderName} 様`,
    '',
    `${CONFIG.TOURNAMENT_NAME} へのエントリーを送信いただきありがとうございます。`,
    `定員（${CONFIG.CAPACITY}チーム）に達しているため、キャンセル待ちとして受け付けました。`,
    '参加できるようになった場合は、あらためてご連絡します。',
    '',
    `受付番号：${entry.id}`,
    `チーム名：${entry.teamName}`,
    `キャンセル待ち：${waitlistNo} 番目`,
    '',
    CONFIG.ORGANIZER_NAME,
  ].join('\n');
  return sendMail_(entry, subject, body);
}

/** 締め切り後に届いた送信へのお知らせメール */
function sendLateMail_(entry) {
  const subject = `【${CONFIG.TOURNAMENT_NAME}】エントリー受付は終了しています（${entry.id}）`;
  const body = [
    `${entry.leaderName} 様`,
    '',
    `${CONFIG.TOURNAMENT_NAME} へのエントリーを送信いただきましたが、`,
    `受付の締め切り（${formatDate_(new Date(CONFIG.DEADLINE))}）を過ぎていたため、受け付けできませんでした。`,
    '',
    'ご事情がある場合は、このメールに返信してお知らせください。',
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

/** 日時を「2026/12/20 23:59」の形の文字列にする（スクリプトのタイムゾーン＝日本時間）。 */
function formatDate_(date) {
  return Utilities.formatDate(date, Session.getScriptTimeZone(), 'yyyy/MM/dd HH:mm');
}
