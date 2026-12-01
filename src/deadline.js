/**
 * 締め切りを設定する。CONFIG.DEADLINE を変えたら、Apps Script エディタからこれを実行する。
 *   - フォームの受付を開く（締め切りを延ばして受付を再開するときにも使える）
 *   - 締め切り日時に closeEntry() が動く時間トリガーを登録し直す
 */
function scheduleDeadline() {
  const deadline = getDeadline_();

  // 前に登録した締め切りトリガーが残っていると二重に動くので、先に消す
  ScriptApp.getProjectTriggers()
    .filter((trigger) => trigger.getHandlerFunction() === 'closeEntry')
    .forEach((trigger) => ScriptApp.deleteTrigger(trigger));
  ScriptApp.newTrigger('closeEntry').timeBased().at(deadline).create();

  const form = getForm_();
  form.setAcceptingResponses(true);
  setClosedMessage_(form);
  console.log(`締め切りを ${formatDate_(deadline)} に設定し、受付を開きました。`);
}

/**
 * フォームの受付を止める。締め切り日時に時間トリガーから呼ばれる（手動で実行してもよい）。
 * 締め切り後に表示する文面は、受付中のうちに scheduleDeadline() で設定してある。
 */
function closeEntry() {
  getForm_().setAcceptingResponses(false);
  console.log('エントリーの受付を締め切りました。');

  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.ENTRY_SHEET_NAME);
  notifyClosed_(getEntryRows_(sheet));
}

/**
 * 締め切り後にフォームに表示する文面を設定する。
 * 受付を止めた直後のフォームに設定すると「フォームを更新するデータが無効です」で失敗したため、
 * 受付中に設定しておく。失敗しても受付の開け閉めは止めたくないので、警告を出すだけにする
 * （その場合は Google の標準の文面が表示される）。
 */
function setClosedMessage_(form) {
  try {
    form.setCustomClosedFormMessage(`${CONFIG.TOURNAMENT_NAME} のエントリー受付は終了しました。`);
  } catch (err) {
    console.warn('締め切り後の文面を設定できませんでした（標準の文面が表示されます）: ' + err);
  }
}

/** CONFIG.DEADLINE を Date にして返す。書き方が正しくないときや過去の日時のときはエラーにする。 */
function getDeadline_() {
  const deadline = new Date(CONFIG.DEADLINE);
  if (isNaN(deadline.getTime())) {
    throw new Error('CONFIG.DEADLINE の書き方が正しくありません: ' + CONFIG.DEADLINE);
  }
  if (deadline <= new Date()) {
    throw new Error('CONFIG.DEADLINE が過去の日時です: ' + CONFIG.DEADLINE);
  }
  return deadline;
}

/** setup() で作ったフォームを開く。 */
function getForm_() {
  const formId = PropertiesService.getScriptProperties().getProperty('FORM_ID');
  if (!formId) {
    throw new Error('FORM_ID がありません。先に setup() を実行してください。');
  }
  return FormApp.openById(formId);
}
