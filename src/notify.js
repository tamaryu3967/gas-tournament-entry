/**
 * Discord への通知（Webhook）。
 * Webhook の URL はスクリプト プロパティ DISCORD_WEBHOOK_URL に保存する（コードには書かない）。
 * 未設定なら通知しないだけで、エントリーの受付はふつうに動く。
 */

/**
 * 通知の設定を確かめるためのテスト。Apps Script エディタから実行する。
 * 初めて実行したときに「外部サービスへの接続」の権限を許可する。
 */
function testDiscordNotify() {
  const ok = postToDiscord_({
    content: `${CONFIG.TOURNAMENT_NAME} のエントリー通知のテストです。`,
  });
  if (!ok) {
    throw new Error('Discord に送れませんでした。ログと DISCORD_WEBHOOK_URL を確認してください。');
  }
  console.log('Discord に送りました。チャンネルを確認してください。');
}

/** 新しいエントリーを Discord に通知する（Embed で表示）。 */
function notifyEntry_(entry, result) {
  // メンバー名は1行に1人なので、空でない行を数える
  const memberCount = entry.members.split('\n').filter((name) => name.trim() !== '').length;
  const status = result.note ? `${result.status}（${result.note}）` : result.status;

  // メールアドレスは個人情報なので Discord には流さない
  postToDiscord_({
    embeds: [
      {
        title: `新しいエントリー：${entry.teamName}（${entry.id}）`,
        color: statusColor_(result.status),
        fields: [
          { name: '状態', value: status, inline: true },
          { name: '受付済', value: `${result.acceptedCount} / ${CONFIG.CAPACITY} チーム`, inline: true },
          { name: '代表者', value: `${entry.leaderName}（Discord: ${entry.discordId}）` },
          { name: 'メンバー', value: `${memberCount} 人（代表者を除く）` },
        ],
        timestamp: entry.submittedAt.toISOString(),
      },
    ],
  });
}

/** 受付を締め切ったことを Discord に通知する。 */
function notifyClosed_(rows) {
  const accepted = countStatus_(rows, STATUS.ACCEPTED);
  const waitlist = countStatus_(rows, STATUS.WAITLIST);
  postToDiscord_({
    content:
      `${CONFIG.TOURNAMENT_NAME} のエントリー受付を締め切りました。\n` +
      `受付済 ${accepted} / ${CONFIG.CAPACITY} チーム、キャンセル待ち ${waitlist} チーム`,
  });
}

/** 状態ごとの Embed の左端の色（16進数のカラーコード）。 */
function statusColor_(status) {
  switch (status) {
    case STATUS.ACCEPTED:
      return 0x2ecc71; // 緑
    case STATUS.WAITLIST:
      return 0xf39c12; // オレンジ
    case STATUS.DUPLICATE:
      return 0x95a5a6; // 灰色
    default:
      return 0xe74c3c; // 赤（締切後など）
  }
}

/**
 * Discord の Webhook にメッセージを送る。送れたら true、送れなかったら false を返す。
 * 通知に失敗しても、エントリーの記録やメール送信は止めない（ログに残すだけ）。
 */
function postToDiscord_(payload) {
  const url = PropertiesService.getScriptProperties().getProperty('DISCORD_WEBHOOK_URL');
  if (!url) {
    console.log('DISCORD_WEBHOOK_URL が未設定のため、Discord には通知しません。');
    return false;
  }

  // フォームに「@everyone」などと書かれても、メンションとして鳴らさない
  payload.allowed_mentions = { parse: [] };

  try {
    const response = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true, // エラーでも例外にせず、ステータスコードで判断する
    });
    const code = response.getResponseCode();
    if (code >= 300) {
      console.error(`Discord への通知に失敗しました（HTTP ${code}）: ${response.getContentText()}`);
      return false;
    }
    return true;
  } catch (err) {
    console.error('Discord への通知に失敗しました: ' + err);
    return false;
  }
}
