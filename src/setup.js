/**
 * 初期設定。Apps Script エディタから 1 回だけ実行する。
 *   1. エントリー用の Google フォームを作り、回答先をこのスプレッドシートにする
 *   2. 「エントリー一覧」シートを用意する
 *   3. フォーム送信時に onEntrySubmit() が動くトリガーを登録する
 *   4. 締め切り日時にフォームの受付を止めるトリガーを登録する（scheduleDeadline）
 */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getScriptProperties();

  if (props.getProperty('FORM_ID')) {
    throw new Error(
      'すでに setup 済みです。やり直す場合は、プロジェクトの設定 > スクリプト プロパティの FORM_ID を削除してください。'
    );
  }
  // 締め切り日時がおかしいと最後の scheduleDeadline() で止まるので、フォームを作る前に確かめる
  getDeadline_();

  // 新しく作ったスプレッドシートは海外のタイムゾーンになっていることがあるため、
  // スクリプトと同じタイムゾーン（appsscript.json の Asia/Tokyo）にそろえる
  ss.setSpreadsheetTimeZone(Session.getScriptTimeZone());

  const form = createEntryForm_();
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  props.setProperty('FORM_ID', form.getId());

  prepareEntrySheet_(ss);
  installSubmitTrigger_(ss);
  scheduleDeadline();

  console.log('回答用URL（参加者に配る）: ' + form.getPublishedUrl());
  console.log('編集用URL（運営用）: ' + form.getEditUrl());
}

/** エントリーフォームを作る。質問文は CONFIG.QUESTIONS を使う。 */
function createEntryForm_() {
  const q = CONFIG.QUESTIONS;
  const form = FormApp.create(CONFIG.TOURNAMENT_NAME + ' エントリーフォーム');
  form.setDescription(
    'チームの代表者が、1チームにつき1回送信してください。送信後、受付確認メールが届きます。'
  );
  form.setConfirmationMessage('エントリーを受け付けました。確認メールをご確認ください。');

  form.addTextItem().setTitle(q.TEAM_NAME).setRequired(true);
  form.addTextItem().setTitle(q.LEADER_NAME).setRequired(true);
  form
    .addTextItem()
    .setTitle(q.EMAIL)
    .setHelpText('受付確認メールの送り先です。')
    .setRequired(true)
    .setValidation(FormApp.createTextValidation().requireTextIsEmail().build());
  form.addTextItem().setTitle(q.DISCORD_ID).setHelpText('例：taro_1234').setRequired(true);
  form.addParagraphTextItem().setTitle(q.MEMBERS).setRequired(true);
  form.addParagraphTextItem().setTitle(q.NOTE); // 任意項目

  // 新しく作ったフォームが「未公開」になる環境があるため、公開の設定ができる場合は公開にする
  if (typeof form.setPublished === 'function') {
    form.setPublished(true);
  }
  return form;
}

/** 「エントリー一覧」シートを作り、見出し行を書く。 */
function prepareEntrySheet_(ss) {
  let sheet = ss.getSheetByName(CONFIG.ENTRY_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.ENTRY_SHEET_NAME, 0); // 一番左に置く
  }
  sheet
    .getRange(1, 1, 1, ENTRY_HEADERS.length)
    .setValues([ENTRY_HEADERS])
    .setFontWeight('bold');
  sheet.setFrozenRows(1);

  // 受付日時の列は日付と時刻で表示する
  const dateCol = ENTRY_HEADERS.indexOf('受付日時') + 1;
  sheet.getRange(2, dateCol, sheet.getMaxRows() - 1, 1).setNumberFormat('yyyy/mm/dd hh:mm');
}

/** フォーム送信トリガーを登録する（同じものが既にあれば何もしない）。 */
function installSubmitTrigger_(ss) {
  const exists = ScriptApp.getProjectTriggers().some(
    (trigger) => trigger.getHandlerFunction() === 'onEntrySubmit'
  );
  if (exists) {
    return;
  }
  ScriptApp.newTrigger('onEntrySubmit').forSpreadsheet(ss).onFormSubmit().create();
}
