const pages = document.querySelectorAll('.page');

function showPage(id) {
  pages.forEach(page => page.classList.toggle('active', page.id === id));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (id === 'list') renderAddressList();
  if (id === 'print') renderPrintList();
  if (id === 'back') renderBack();
  if (id === 'back-menu') renderBackDesignList();
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-page]');
  if (button) {
    if (button.dataset.page === 'add') prepareAddressFormForCreate();
    showPage(button.dataset.page);
  }
});

const fileInput = document.querySelector('#fileInput');
const fileStatus = document.querySelector('#fileStatus');
const importButton = document.querySelector('#importButton');

fileInput.addEventListener('change', () => {
  const file = fileInput.files[0];
  fileStatus.textContent = file ? `選択中：${file.name}` : 'ファイルはまだ選択されていません。';
  importButton.disabled = !file;
});

importButton.addEventListener('click', () => {
  importWorkbook();
});

let addresses = JSON.parse(localStorage.getItem('hagakiAddresses') || '[]');
let senders = JSON.parse(localStorage.getItem('hagakiSenders') || '[]');
let editingAddressId = null;
let previewAddresses = [];
let previewIndex = 0;
const fontFamilies = {
  'dfp-kaisho': '"DFP極太楷書体", "ＤＦＰ極太楷書体", "Yu Mincho", serif',
  'hgp-gyosho': '"HGP行書体", "ＨＧＰ行書体", "Yu Mincho", serif',
  'yu-mincho': '"Yu Mincho", "YuMincho", serif',
  'ms-mincho': '"MS Mincho", "ＭＳ 明朝", serif',
  'yu-gothic': '"Yu Gothic", "Yu Gothic UI", sans-serif',
  'meiryo': 'Meiryo, "メイリオ", sans-serif',
  'ms-gothic': '"MS Gothic", "ＭＳ ゴシック", sans-serif',
  'serif': 'serif'
};
const savedLayout = JSON.parse(localStorage.getItem('hagakiLayout') || '{}');
const confirmedLayouts = JSON.parse(localStorage.getItem('hagakiConfirmedLayouts') || '{}');
const layoutTemplates = JSON.parse(localStorage.getItem('hagakiLayoutTemplates') || '{}');
const layoutFieldIds = ['recipientAddress1','recipientAddress2','recipientCompany','recipientRole1','recipientRole2','recipientName'];
const defaultFieldVisibility = Object.fromEntries(layoutFieldIds.map(id => [id, true]));
let currentFieldVisibility = { ...defaultFieldVisibility };
const layoutControlIds = ['preprintedVisible','printDataVisible','writingMode','senderVisible','recipientFont','senderFont','nameSize','nameOffsetY','companySize','companyOffsetY','addressSize','senderSize','postalOffsetX','postalOffsetY','offsetX','offsetY'];
if (savedLayout.fontDefaultVersion !== 2) {
  savedLayout.recipientFont = 'dfp-kaisho';
  savedLayout.senderFont = 'dfp-kaisho';
  savedLayout.fontDefaultVersion = 2;
}

async function importWorkbook() {
  const file = fileInput.files[0];
  if (!file) return;
  importButton.disabled = true;
  fileStatus.textContent = 'Excelを読み込んでいます…';
  try {
    const result = await window.HagakiWorkbook.parse(file);
    addresses = result.addresses;
    senders = result.senders || [];
    localStorage.setItem('hagakiAddresses', JSON.stringify(addresses));
    localStorage.setItem('hagakiSenders', JSON.stringify(senders));
    fileStatus.textContent = `${addresses.length}件の住所を取り込みました。`;
    document.querySelector('#importPreview').innerHTML = `<div class="notice">取り込み完了：${addresses.length}件<br>「住所録を見る」または「住所録から印刷する」へ進めます。</div>`;
  } catch (error) {
    fileStatus.textContent = '取り込みに失敗しました。';
    document.querySelector('#importPreview').innerHTML = `<div class="notice error">${escapeHtml(error.message)}</div>`;
  } finally { importButton.disabled = false; }
}

function normalizeLegalCompanyName(value='') {
  return String(value)
    .replace(/[（(]株[）)]|㈱/gu, '株式会社')
    .replace(/[（(]有[）)]|㈲/gu, '有限会社')
    .replace(/東京[ \t\u3000]+本社/gu, '東京本社');
}
function spaceLegalCompanyName(value='') {
  return normalizeLegalCompanyName(value)
    .replace(/[ \t\u3000]+/gu, ' ')
    .replace(/(\S)(株式会社|有限会社)(?=$|\s)/gu, '$1 $2')
    .trim();
}
function formatPersonName(value='') {
  const name = String(value).trim()
    .replace(/[ \t\u3000]+/gu, ' ')
    .replace(/東京 本社/gu, '東京本社');
  if (!name || name.includes(' ')) return name;
  const characters = [...name];
  if (!/^[々〆ヶ一-龯ぁ-ゖァ-ヺー]+$/u.test(name) || characters.length < 2) return name;
  const surnameLength = characters.length === 2 ? 1 : 2;
  return `${characters.slice(0, surnameLength).join('')} ${characters.slice(surnameLength).join('')}`;
}
function addressName(a) { return a['会社名'] ? spaceLegalCompanyName(a['会社名']) : formatPersonName(a['氏名1']) || '名称未入力'; }
function addressSubName(a) {
  if (!a['会社名']) return '';
  return [getRole1(a), getRole2(a), formatPersonName(a['氏名1']), a['敬称1'] || ''].filter(Boolean).join(' ');
}
function getRole1(a) { return a['役職1'] || (a['役職'] === '代表取締役' ? a['役職'] : ''); }
function getRole2(a) { return a['役職2'] || (['代表', '会長', '理事長'].includes(a['役職']) ? a['役職'] : ''); }
function escapeHtml(value='') { return String(value).replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c])); }

function rowHtml(a, checkbox = false) {
  const checked = a['印刷対象'] !== 'いいえ' ? 'checked' : '';
  const contents = `${checkbox ? `<input class="print-check" type="checkbox" data-id="${escapeHtml(a['宛名ID'])}" ${checked}>` : '<span class="edit-mark">修正</span>'}<strong>${escapeHtml(a['宛名ID'])}</strong><div class="name">${escapeHtml(addressName(a))}<small>${escapeHtml(addressSubName(a))}</small></div><div class="address">〒${escapeHtml(a['郵便番号'])}<small>${escapeHtml((a['住所1'] || '') + (a['住所2'] || ''))}</small></div>`;
  return checkbox
    ? `<div class="address-row">${contents}</div>`
    : `<button type="button" class="address-row address-edit-row" data-edit-id="${escapeHtml(a['宛名ID'])}" aria-label="${escapeHtml(addressName(a))}を修正">${contents}</button>`;
}

function renderAddressList() {
  const q = document.querySelector('#searchInput').value.trim().toLowerCase();
  const filtered = addresses.filter(a => Object.values(a).join(' ').toLowerCase().includes(q));
  document.querySelector('#recordCount').textContent = `${filtered.length}件`;
  document.querySelector('#addressList').innerHTML = filtered.length ? filtered.map(a => rowHtml(a)).join('') : '<div class="empty-state">住所録がありません。先にExcelを取り込んでください。</div>';
}

function renderPrintList() {
  const hasData = addresses.length > 0;
  document.querySelector('#printEmpty').hidden = hasData;
  document.querySelector('#printContent').hidden = !hasData;
  if (!hasData) return;
  document.querySelector('#printList').innerHTML = addresses.map(a => rowHtml(a, true)).join('');
  updatePrintCount();
}

function updatePrintCount() {
  const count = document.querySelectorAll('.print-check:checked').length;
  document.querySelector('#printCount').textContent = `${count}件を印刷対象に選択中`;
}

document.querySelector('#searchInput').addEventListener('input', renderAddressList);
document.querySelector('#addressList').addEventListener('click', event => {
  const row = event.target.closest('[data-edit-id]');
  if (row) openAddressEditor(row.dataset.editId);
});
document.querySelector('#printList').addEventListener('change', updatePrintCount);
function setAllPrintChecks(checked) {
  document.querySelectorAll('.print-check').forEach(box => { box.checked = checked; });
  updatePrintCount();
}
document.querySelector('#uncheckAll').addEventListener('click', () => setAllPrintChecks(false));
document.querySelector('#checkAll').addEventListener('click', () => setAllPrintChecks(true));
document.querySelector('#previewButton').addEventListener('click', () => {
  const ids = [...document.querySelectorAll('.print-check:checked')].map(x => x.dataset.id);
  previewAddresses = addresses.filter(a => ids.includes(a['宛名ID']));
  if (!previewAddresses.length) return alert('印刷する宛先を1件以上選んでください。');
  previewIndex = 0;
  showPage('preview');
  renderPostcard();
});

function formatPostal(value='') { return String(value).replace(/\D/g, '').padEnd(7, ' '); }
function honorific(value='') { return value && value !== 'なし' ? value : ''; }
function formatAddressForWritingMode(value='', vertical=false) {
  const address = String(value);
  if (!vertical) return address;
  return address
    .replace(/[-‐‑‒–—―−－]/gu, '︱')
    .replace(/(?<=\d)ー(?=\d)/gu, '︱');
}
function formatCompanyForWritingMode(value='', vertical=false) {
  const company = normalizeLegalCompanyName(value);
  return company
    .replace(/[ \t\u3000]+/gu, ' ')
    .replace(/(\S)(株式会社|有限会社)(?=$|\s)/gu, '$1 $2')
    .trim();
}

function renderPostcard(persistLayout = true) {
  const a = previewAddresses[previewIndex];
  if (!a) return;
  clearFieldLayout();
  document.querySelector('#roleVisible').value = a['役職表示'] === '表示しない' ? '表示しない' : '表示する';
  const postal = formatPostal(a['郵便番号']);
  document.querySelector('#postalBoxes').innerHTML = [...postal].map(x => `<span>${escapeHtml(x)}</span>`).join('');
  document.querySelector('#recipientAddress1').dataset.originalAddress = a['住所1'] || '';
  document.querySelector('#recipientAddress2').dataset.originalAddress = a['住所2'] || '';
  const rolesVisible = a['役職表示'] !== '表示しない';
  const printedRole1 = rolesVisible ? getRole1(a) : '';
  const printedRole2 = rolesVisible ? getRole2(a) : '';
  document.querySelector('#postcard').classList.toggle('role-hidden', !printedRole1 && !printedRole2);
  document.querySelector('#postcard').classList.toggle('role2-hidden', !printedRole2);
  const recipientCompany = [a['会社名'], a['部署名']].filter(Boolean).join(' ');
  const companyOnly = Boolean(a['会社名'] && !a['氏名1'] && !a['氏名2']);
  document.querySelector('#recipientCompany').dataset.originalCompany = recipientCompany;
  document.querySelector('#recipientRole1').dataset.originalRole = printedRole1;
  document.querySelector('#recipientRole2').dataset.originalRole = printedRole2;
  const names = [];
  if (a['氏名1']) names.push(`${formatPersonName(a['氏名1'])} ${honorific(a['敬称1'])}`);
  if (a['氏名2']) names.push(`${formatPersonName(a['氏名2'])} ${honorific(a['敬称2'])}`);
  const recipientName = document.querySelector('#recipientName');
  recipientName.dataset.companyOnlyHonorific = companyOnly ? '御中' : '';
  recipientName.innerHTML = companyOnly ? '御中' : names.map(escapeHtml).join('<br>').replace(/東京 本社/gu, '東京本社');
  const s = senders.find(x => x['既定'] === 'はい') || senders[0] || {};
  const senderLines = [
    `〒${s['郵便番号'] || ''}`,
    `${s['住所1'] || ''}${s['住所2'] || ''}`,
    spaceLegalCompanyName(s['会社名'] || ''),
    [s['役職'], formatPersonName(s['氏名1']), formatPersonName(s['氏名2'])].filter(Boolean).join(' ')
  ];
  document.querySelector('#senderBlock').innerHTML = senderLines.map((line, index) => `<div class="sender-line sender-line-${index + 1}">${escapeHtml(line) || '&nbsp;'}</div>`).join('');
  document.querySelector('#previewPosition').textContent = `${previewIndex + 1} / ${previewAddresses.length}　${a['宛名ID']}`;
  document.querySelector('#prevAddress').disabled = previewIndex === 0;
  document.querySelector('#nextAddress').disabled = previewIndex === previewAddresses.length - 1;
  restoreLayoutForAddress(a['宛名ID']);
  applyLayout(persistLayout);
}

function captureLayout() {
  return Object.fromEntries(layoutControlIds.map(id => [id, document.querySelector(`#${id}`).value]));
}

function restoreLayoutForAddress(addressId) {
  const confirmed = confirmedLayouts[addressId];
  const layout = confirmed || savedLayout;
  for (const [id, value] of Object.entries(layout)) {
    const element = document.querySelector(`#${id}`);
    if (element && value !== undefined) element.value = value;
  }
  applyFieldVisibility(confirmed?.fieldVisibility || defaultFieldVisibility);
  if (confirmed?.fields) applyFieldLayout(confirmed.fields);
  const status = document.querySelector('#layoutStatus');
  status.textContent = confirmed ? '配置確定済み' : '配置未確定';
  status.classList.toggle('confirmed', Boolean(confirmed));
}

function clearFieldLayout() {
  const postcard = document.querySelector('#postcard');
  postcard.classList.remove('layout-editing', 'custom-layout');
  document.querySelector('.preview-workspace').classList.remove('layout-editor-open');
  document.querySelector('.layer-panel').setAttribute('aria-hidden', 'true');
  document.querySelector('#toggleLayoutEditor').textContent = 'レイアウト編集';
  applyFieldVisibility(defaultFieldVisibility);
  setActiveLayer(null);
  for (const id of layoutFieldIds) {
    const style = document.querySelector(`#${id}`).style;
    for (const property of ['position','left','top','right','bottom','width','height','margin','transform']) style.removeProperty(property);
  }
}

function applyFieldVisibility(visibility) {
  currentFieldVisibility = { ...defaultFieldVisibility, ...(visibility || {}) };
  for (const id of layoutFieldIds) {
    const visible = currentFieldVisibility[id] !== false;
    document.querySelector(`#${id}`).classList.toggle('field-off', !visible);
    const toggle = document.querySelector(`.layer-toggle[data-field-id="${id}"]`);
    if (toggle) {
      toggle.textContent = visible ? 'ON' : 'OFF';
      toggle.classList.toggle('off', !visible);
      toggle.setAttribute('aria-pressed', visible ? 'true' : 'false');
    }
  }
}

function setActiveLayer(id) {
  for (const fieldId of layoutFieldIds) {
    document.querySelector(`#${fieldId}`).classList.toggle('layer-selected', fieldId === id);
    document.querySelector(`.layer-select[data-field-id="${fieldId}"]`)?.classList.toggle('active', fieldId === id);
  }
}

function applyLayout(persistLayout = true) {
  const postcard = document.querySelector('#postcard');
  const isVertical = document.querySelector('#writingMode').value === 'vertical';
  postcard.classList.toggle('vertical', isVertical);
  postcard.classList.toggle('horizontal', !isVertical);
  for (const id of ['recipientAddress1', 'recipientAddress2']) {
    const element = document.querySelector(`#${id}`);
    element.textContent = formatAddressForWritingMode(element.dataset.originalAddress || '', isVertical);
  }
  const recipientCompany = document.querySelector('#recipientCompany');
  recipientCompany.textContent = formatCompanyForWritingMode(recipientCompany.dataset.originalCompany || '', isVertical);
  for (const id of ['recipientRole1', 'recipientRole2']) {
    const element = document.querySelector(`#${id}`);
    element.textContent = element.dataset.originalRole || '';
  }
  const recipientName = document.querySelector('#recipientName');
  if (recipientName.dataset.companyOnlyHonorific) recipientName.textContent = recipientName.dataset.companyOnlyHonorific;
  postcard.classList.toggle('hide-preview-background', document.querySelector('#preprintedVisible').value === 'hide');
  postcard.classList.toggle('hide-preview-data', document.querySelector('#printDataVisible').value === 'hide');
  const size = document.querySelector('#nameSize').value;
  const nameOffsetY = document.querySelector('#nameOffsetY').value;
  const companySize = document.querySelector('#companySize').value;
  const companyOffsetY = document.querySelector('#companyOffsetY').value;
  const addressSize = document.querySelector('#addressSize').value;
  const senderSize = document.querySelector('#senderSize').value;
  const postalX = document.querySelector('#postalOffsetX').value;
  const postalY = document.querySelector('#postalOffsetY').value;
  const x = document.querySelector('#offsetX').value;
  const y = document.querySelector('#offsetY').value;
  document.querySelector('#recipientBlock').style.fontFamily = fontFamilies[document.querySelector('#recipientFont').value];
  document.querySelector('#senderBlock').style.fontFamily = fontFamilies[document.querySelector('#senderFont').value];
  document.querySelector('#senderBlock').style.display = document.querySelector('#senderVisible').value === 'show' ? 'block' : 'none';
  document.querySelector('#recipientName').style.fontSize = `${size}px`;
  const customLayout = postcard.classList.contains('custom-layout');
  document.querySelector('#recipientName').style.transform = customLayout ? 'none' : `translateY(${nameOffsetY}px)`;
  document.querySelector('#recipientCompany').style.fontSize = `${companySize}px`;
  document.querySelector('#recipientCompany').style.transform = customLayout ? 'none' : `translateY(${companyOffsetY}px)`;
  for (const id of ['recipientRole1', 'recipientRole2']) {
    document.querySelector(`#${id}`).style.fontSize = `${Math.max(14, Number(companySize) - 2)}px`;
    document.querySelector(`#${id}`).style.transform = customLayout ? 'none' : `translateY(${companyOffsetY}px)`;
  }
  document.querySelector('#recipientAddress1').style.fontSize = `${addressSize}px`;
  document.querySelector('#recipientAddress2').style.fontSize = `${addressSize}px`;
  document.querySelector('#senderBlock').style.fontSize = `${senderSize}px`;
  document.querySelector('#recipientBlock').style.transform = `translate(${x}px, ${y}px)`;
  document.querySelector('#postalBoxes').style.transform = `translate(${postalX}mm, ${postalY}mm)`;
  document.querySelector('#nameSizeValue').textContent = `${size}px`;
  document.querySelector('#nameOffsetYValue').textContent = `${nameOffsetY}px`;
  document.querySelector('#companySizeValue').textContent = `${companySize}px`;
  document.querySelector('#companyOffsetYValue').textContent = `${companyOffsetY}px`;
  document.querySelector('#addressSizeValue').textContent = `${addressSize}px`;
  document.querySelector('#senderSizeValue').textContent = `${senderSize}px`;
  document.querySelector('#postalOffsetXValue').textContent = `${postalX}mm`;
  document.querySelector('#postalOffsetYValue').textContent = `${postalY}mm`;
  document.querySelector('#offsetXValue').textContent = `${x}px`;
  document.querySelector('#offsetYValue').textContent = `${y}px`;
  if (persistLayout) {
    Object.assign(savedLayout, captureLayout(), { fontDefaultVersion: 2 });
    localStorage.setItem('hagakiLayout', JSON.stringify(savedLayout));
  }
}

function makeLayoutFieldsAbsolute() {
  const postcard = document.querySelector('#postcard');
  const block = document.querySelector('#recipientBlock');
  postcard.classList.add('layout-editing', 'custom-layout');
  document.querySelector('.preview-workspace').classList.add('layout-editor-open');
  document.querySelector('.layer-panel').setAttribute('aria-hidden', 'false');
  const blockRect = block.getBoundingClientRect();
  for (const id of layoutFieldIds) {
    const field = document.querySelector(`#${id}`);
    const wasOff = field.classList.contains('field-off');
    if (wasOff) field.classList.remove('field-off');
    const rect = field.getBoundingClientRect();
    if (!field.style.left) {
      field.style.left = `${Math.max(0, rect.left - blockRect.left)}px`;
      field.style.top = `${Math.max(0, rect.top - blockRect.top)}px`;
      field.style.width = `${Math.max(30, rect.width)}px`;
      field.style.height = `${Math.max(40, rect.height)}px`;
    }
    field.style.position = 'absolute';
    field.style.right = 'auto';
    field.style.bottom = 'auto';
    field.style.margin = '0';
    field.style.transform = 'none';
    if (wasOff) field.classList.add('field-off');
  }
}

function captureFieldLayout() {
  const blockRect = document.querySelector('#recipientBlock').getBoundingClientRect();
  return Object.fromEntries(layoutFieldIds.map(id => {
    const field = document.querySelector(`#${id}`);
    const wasOff = field.classList.contains('field-off');
    if (wasOff) field.classList.remove('field-off');
    const rect = field.getBoundingClientRect();
    if (wasOff) field.classList.add('field-off');
    return [id, {
      x: (rect.left - blockRect.left) / blockRect.width,
      y: (rect.top - blockRect.top) / blockRect.height,
      w: rect.width / blockRect.width,
      h: rect.height / blockRect.height
    }];
  }));
}

function applyFieldLayout(fields) {
  const block = document.querySelector('#recipientBlock');
  const width = block.clientWidth;
  const height = block.clientHeight;
  document.querySelector('#postcard').classList.add('custom-layout');
  for (const id of layoutFieldIds) {
    const geometry = fields?.[id];
    const field = document.querySelector(`#${id}`);
    if (id === 'recipientRole1' || id === 'recipientRole2') {
      // Older layouts can contain a zero-size box captured while the role was hidden.
      if (!geometry || ![geometry.x, geometry.y, geometry.w, geometry.h].every(Number.isFinite)
          || geometry.w <= 0 || geometry.h <= 0) {
        for (const property of ['position', 'left', 'top', 'right', 'bottom', 'width', 'height', 'margin', 'transform']) {
          field.style.removeProperty(property);
        }
        const name = fields?.recipientName;
        if (id === 'recipientRole2' && document.querySelector('#writingMode').value === 'vertical'
            && name && [name.x, name.y, name.w].every(Number.isFinite) && name.w > 0) {
          const fontSize = Math.max(14, Number(document.querySelector('#companySize').value) - 2);
          Object.assign(field.style, {
            right: 'auto',
            left: `${(name.x + name.w) * width - 1.2 * fontSize}px`,
            top: `${name.y * height - 3.4 * fontSize}px`,
            width: `${1.2 * fontSize}px`,
            height: `${3.2 * fontSize}px`
          });
        }
        continue;
      }
    }
    if (!geometry) continue;
    Object.assign(field.style, {
      position: 'absolute', right: 'auto', bottom: 'auto', margin: '0', transform: 'none',
      left: `${geometry.x * width}px`, top: `${geometry.y * height}px`,
      width: `${geometry.w * width}px`, height: `${geometry.h * height}px`
    });
  }
}

function renderLayoutTemplateOptions(selected='') {
  const select = document.querySelector('#layoutTemplateSelect');
  const names = Object.keys(layoutTemplates).sort((a, b) => a.localeCompare(b, 'ja'));
  select.innerHTML = `<option value="">テンプレートを選択</option>${names.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('')}`;
  if (selected && layoutTemplates[selected]) select.value = selected;
}

document.querySelector('#toggleLayoutEditor').addEventListener('click', () => {
  const postcard = document.querySelector('#postcard');
  if (postcard.classList.contains('layout-editing')) {
    postcard.classList.remove('layout-editing');
    document.querySelector('.preview-workspace').classList.remove('layout-editor-open');
    document.querySelector('.layer-panel').setAttribute('aria-hidden', 'true');
    setActiveLayer(null);
    document.querySelector('#toggleLayoutEditor').textContent = 'レイアウト編集';
  } else {
    makeLayoutFieldsAbsolute();
    document.querySelector('#toggleLayoutEditor').textContent = '編集を終了';
  }
});

for (const id of layoutFieldIds) {
  const field = document.querySelector(`#${id}`);
  field.addEventListener('pointerdown', event => {
    if (!document.querySelector('#postcard').classList.contains('layout-editing')) return;
    setActiveLayer(id);
    const rect = field.getBoundingClientRect();
    if (rect.right - event.clientX < 18 && rect.bottom - event.clientY < 18) return;
    event.preventDefault();
    field.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startY = event.clientY;
    const startLeft = parseFloat(field.style.left) || 0;
    const startTop = parseFloat(field.style.top) || 0;
    const block = document.querySelector('#recipientBlock');
    const move = moveEvent => {
      const maxLeft = block.clientWidth - field.offsetWidth;
      const maxTop = block.clientHeight - field.offsetHeight;
      field.style.left = `${Math.max(0, Math.min(maxLeft, startLeft + moveEvent.clientX - startX))}px`;
      field.style.top = `${Math.max(0, Math.min(maxTop, startTop + moveEvent.clientY - startY))}px`;
    };
    const stop = () => {
      field.removeEventListener('pointermove', move);
      field.removeEventListener('pointerup', stop);
      field.removeEventListener('pointercancel', stop);
    };
    field.addEventListener('pointermove', move);
    field.addEventListener('pointerup', stop);
    field.addEventListener('pointercancel', stop);
  });
}

document.querySelector('#layoutLayerButtons').addEventListener('click', event => {
  const button = event.target.closest('[data-field-id]');
  if (!button) return;
  const id = button.dataset.fieldId;
  if (button.classList.contains('layer-select')) {
    if (!document.querySelector('#postcard').classList.contains('layout-editing')) makeLayoutFieldsAbsolute();
    setActiveLayer(id);
  } else {
    currentFieldVisibility[id] = currentFieldVisibility[id] === false;
    applyFieldVisibility(currentFieldVisibility);
    setActiveLayer(id);
    const status = document.querySelector('#layoutStatus');
    status.textContent = '変更あり・再確定が必要';
    status.classList.remove('confirmed');
  }
});

document.querySelector('#saveLayoutTemplate').addEventListener('click', () => {
  const name = document.querySelector('#layoutTemplateName').value.trim();
  const status = document.querySelector('#layoutTemplateStatus');
  if (!name) { status.textContent = 'テンプレート名を入力してください。'; return; }
  makeLayoutFieldsAbsolute();
  layoutTemplates[name] = { writingMode: document.querySelector('#writingMode').value, fields: captureFieldLayout(), fieldVisibility: { ...currentFieldVisibility } };
  localStorage.setItem('hagakiLayoutTemplates', JSON.stringify(layoutTemplates));
  renderLayoutTemplateOptions(name);
  status.textContent = `「${name}」を保存しました。`;
});

document.querySelector('#layoutTemplateSelect').addEventListener('change', event => {
  const template = layoutTemplates[event.target.value];
  if (!template) return;
  document.querySelector('#writingMode').value = template.writingMode || 'vertical';
  applyLayout();
  applyFieldLayout(template.fields);
  applyFieldVisibility(template.fieldVisibility || defaultFieldVisibility);
  document.querySelector('#layoutTemplateName').value = event.target.value;
  document.querySelector('#layoutTemplateStatus').textContent = `「${event.target.value}」を適用しました。`;
});
renderLayoutTemplateOptions();

document.querySelector('#prevAddress').addEventListener('click', () => { if (previewIndex > 0) { previewIndex--; renderPostcard(); } });
document.querySelector('#nextAddress').addEventListener('click', () => { if (previewIndex < previewAddresses.length - 1) { previewIndex++; renderPostcard(); } });
document.querySelector('#roleVisible').addEventListener('change', event => {
  const current = previewAddresses[previewIndex];
  if (!current) return;
  current['役職表示'] = event.target.value;
  localStorage.setItem('hagakiAddresses', JSON.stringify(addresses));
  renderPostcard();
});
layoutControlIds.forEach(id => document.querySelector(`#${id}`).addEventListener('input', () => {
  applyLayout();
  const current = previewAddresses[previewIndex];
  if (current) {
    const status = document.querySelector('#layoutStatus');
    status.textContent = confirmedLayouts[current['宛名ID']] ? '変更あり・再確定が必要' : '配置未確定';
    status.classList.remove('confirmed');
  }
}));
document.querySelector('#resetLayout').addEventListener('click', () => {
  document.querySelector('#preprintedVisible').value = 'show';
  document.querySelector('#printDataVisible').value = 'show';
  document.querySelector('#writingMode').value = 'vertical';
  document.querySelector('#senderVisible').value = 'show';
  document.querySelector('#recipientFont').value = 'dfp-kaisho';
  document.querySelector('#senderFont').value = 'dfp-kaisho';
  document.querySelector('#nameSize').value = 28;
  document.querySelector('#nameOffsetY').value = 0;
  document.querySelector('#companySize').value = 18;
  document.querySelector('#companyOffsetY').value = 0;
  document.querySelector('#addressSize').value = 15;
  document.querySelector('#senderSize').value = 10;
  document.querySelector('#postalOffsetX').value = 0;
  document.querySelector('#postalOffsetY').value = 0;
  document.querySelector('#offsetX').value = 0;
  document.querySelector('#offsetY').value = 0;
  applyLayout();
});
function buildBatchPrint() {
  const postcard = document.querySelector('#postcard');
  const index = previewIndex;
  const controls = captureLayout();
  const custom = postcard.classList.contains('custom-layout');
  const editing = postcard.classList.contains('layout-editing');
  const fields = custom ? captureFieldLayout() : null;
  const visibility = { ...currentFieldVisibility };
  const activeLayer = postcard.querySelector('.layer-selected')?.id ?? null;
  const status = document.querySelector('#layoutStatus');
  const statusText = status.textContent;
  const statusClass = status.className;
  const pages = document.createElement('div');
  pages.id = 'batchPrintPages';
  const copyPostcard = () => {
    const copy = postcard.cloneNode(true);
    copy.removeAttribute('id');
    copy.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
    copy.classList.remove('layout-editing');
    return copy;
  };
  const current = copyPostcard();
  try {
    previewAddresses.forEach((_, entryIndex) => {
      if (entryIndex === index) {
        pages.append(current);
        return;
      }
      previewIndex = entryIndex;
      renderPostcard(false);
      pages.append(copyPostcard());
    });
  } finally {
    previewIndex = index;
    renderPostcard(false);
    for (const [id, value] of Object.entries(controls)) document.getElementById(id).value = value;
    if (fields) applyFieldLayout(fields);
    applyFieldVisibility(visibility);
    applyLayout(false);
    if (editing) {
      makeLayoutFieldsAbsolute();
      document.querySelector('#toggleLayoutEditor').textContent = '編集を終了';
    }
    setActiveLayer(activeLayer);
    status.textContent = statusText;
    status.className = statusClass;
  }
  return pages;
}

function printSide(side) {
  const pages = side === 'batch' ? buildBatchPrint() : null;
  if (pages) document.body.append(pages);
  const printClass = `print-${side}`;
  const cleanup = () => {
    document.body.classList.remove(printClass);
    pages?.remove();
  };
  document.body.classList.add(printClass);
  window.addEventListener('afterprint', cleanup, { once: true });
  try {
    window.print();
  } finally {
    window.removeEventListener('afterprint', cleanup);
    cleanup();
  }
}
const printWizardFields = ['wizardPrinter','wizardPaper','wizardFeed','wizardSide','wizardOrientation','wizardDuplex','wizardColor','wizardQuality','wizardScale','wizardCopies'];
function openPrintWizard(side='front') {
  const settings = JSON.parse(localStorage.getItem('hagakiPrinterSettings') || '{}');
  for (const id of printWizardFields) {
    const field = document.querySelector(`#${id}`);
    if (settings[id] !== undefined) field.value = settings[id];
  }
  document.querySelector('#wizardSide').value = side;
  const scope = document.querySelector('#wizardAddressScope');
  scope.value = 'current';
  scope.options[1].textContent = `選択した宛先をまとめて印刷（${previewAddresses.length}件）`;
  scope.options[1].disabled = previewAddresses.length < 2;
  scope.closest('label').hidden = side !== 'front';
  document.querySelector('#printWizard').hidden = false;
  document.querySelector('#wizardPrinter').focus();
}
function closePrintWizard() { document.querySelector('#printWizard').hidden = true; }
document.querySelector('#printPostcard').addEventListener('click', () => openPrintWizard('front'));
document.querySelector('#wizardSide').addEventListener('change', event => {
  document.querySelector('#wizardAddressScope').closest('label').hidden = event.target.value !== 'front';
});
document.querySelectorAll('[data-close-print-wizard]').forEach(button => button.addEventListener('click', closePrintWizard));
document.querySelector('#openSystemPrint').addEventListener('click', () => {
  const settings = Object.fromEntries(printWizardFields.map(id => [id, document.querySelector(`#${id}`).value]));
  localStorage.setItem('hagakiPrinterSettings', JSON.stringify(settings));
  closePrintWizard();
  if (settings.wizardSide === 'back') printSide('back');
  else printSide(document.querySelector('#wizardAddressScope').value === 'all' && previewAddresses.length > 1 ? 'batch' : 'front');
});
document.addEventListener('keydown', event => { if (event.key === 'Escape' && !document.querySelector('#printWizard').hidden) closePrintWizard(); });
document.querySelector('#confirmLayout').addEventListener('click', () => {
  const current = previewAddresses[previewIndex];
  if (!current) return;
  confirmedLayouts[current['宛名ID']] = { ...captureLayout(), fields: captureFieldLayout(), fieldVisibility: { ...currentFieldVisibility }, confirmedAt: new Date().toISOString() };
  localStorage.setItem('hagakiConfirmedLayouts', JSON.stringify(confirmedLayouts));
  const status = document.querySelector('#layoutStatus');
  status.textContent = '配置確定済み';
  status.classList.add('confirmed');
});

for (const [id, value] of Object.entries(savedLayout)) {
  const element = document.querySelector(`#${id}`);
  if (element && value !== undefined) element.value = value;
}

const backSettings = JSON.parse(localStorage.getItem('hagakiBack') || '{}');
if (!localStorage.getItem('hagakiBackAlignV2')) {
  backSettings.backAlign = 'start';
  localStorage.setItem('hagakiBackAlignV2', '1');
}
if (backSettings.backAlign === 'left') backSettings.backAlign = 'start';
if (backSettings.backAlign === 'right') backSettings.backAlign = 'end';
let backDesigns = JSON.parse(localStorage.getItem('hagakiBackDesigns') || '{}');
if (!localStorage.getItem('hagakiBackRightMarginV3')) {
  backSettings.backRightMargin = '2';
  for (const design of Object.values(backDesigns)) design.backRightMargin = '2';
  localStorage.setItem('hagakiBackDesigns', JSON.stringify(backDesigns));
  localStorage.setItem('hagakiBackRightMarginV3', '1');
}
if (!localStorage.getItem('hagakiBackVerticalLayoutV4')) {
  backSettings.backRightMargin = '10';
  for (const design of Object.values(backDesigns)) design.backRightMargin = '10';
  localStorage.setItem('hagakiBackDesigns', JSON.stringify(backDesigns));
  localStorage.setItem('hagakiBackVerticalLayoutV4', '1');
}
let currentBackDesignId = null;
const backIds = ['backDesignName','backHeading','backMessage','backSenderPostal','backSenderDetails','backFont','backSize','backAlign','backWritingMode','backRightMargin','backBackground','backBackgroundOpacity'];
const backLayoutFieldIds = ['backHeadingPreview', 'backText', 'backSenderPostalPreview', 'backSenderDetailsPreview'];
const defaultBackLayout = {
  backHeadingPreview: { x: .91, y: .101, w: .08, h: .709 },
  backText: { x: .30, y: .101, w: .60, h: .764 },
  backSenderPostalPreview: { x: .22, y: .459, w: .08, h: .108 },
  backSenderDetailsPreview: { x: .08, y: .574, w: .22, h: .358 }
};
function cloneBackLayout(layout) {
  return Object.fromEntries(Object.entries(layout || defaultBackLayout).map(([id, geometry]) => [id, { ...geometry }]));
}
let currentBackLayout = cloneBackLayout(backSettings.backLayout || defaultBackLayout);
const defaultBackStyles = {
  backHeadingPreview: { font: 'dfp-kaisho', size: 24, color: '#111111', writingMode: 'vertical' },
  backText: { font: 'dfp-kaisho', size: 18, color: '#111111', writingMode: 'vertical' },
  backSenderPostalPreview: { font: 'dfp-kaisho', size: 11, color: '#111111', writingMode: 'vertical' },
  backSenderDetailsPreview: { font: 'dfp-kaisho', size: 13, color: '#111111', writingMode: 'vertical' }
};
let currentBackStyles = normalizeBackStyles(backSettings.backStyles, backSettings);
let activeBackFormatTarget = 'backText';

function applyBackLayout(layout = currentBackLayout) {
  const postcard = document.querySelector('#backPostcard');
  if (!postcard.clientWidth || !postcard.clientHeight) return;
  currentBackLayout = layout || defaultBackLayout;
  for (const id of backLayoutFieldIds) {
    const geometry = currentBackLayout[id] || defaultBackLayout[id];
    const field = document.querySelector(`#${id}`);
    Object.assign(field.style, {
      left: `${geometry.x * postcard.clientWidth}px`, top: `${geometry.y * postcard.clientHeight}px`,
      width: `${geometry.w * postcard.clientWidth}px`, height: `${geometry.h * postcard.clientHeight}px`,
      right: 'auto', bottom: 'auto'
    });
  }
}

function captureBackLayout() {
  const postcard = document.querySelector('#backPostcard');
  if (!postcard.clientWidth || !postcard.clientHeight) return currentBackLayout;
  return Object.fromEntries(backLayoutFieldIds.map(id => {
    const field = document.querySelector(`#${id}`);
    return [id, {
      x: field.offsetLeft / postcard.clientWidth, y: field.offsetTop / postcard.clientHeight,
      w: field.offsetWidth / postcard.clientWidth, h: field.offsetHeight / postcard.clientHeight
    }];
  }));
}

function setActiveBackLayoutField(id) {
  backLayoutFieldIds.forEach(fieldId => document.querySelector(`#${fieldId}`).classList.toggle('back-field-active', fieldId === id));
}

function normalizeBackStyles(styles, legacy = {}) {
  const result = {};
  for (const id of backLayoutFieldIds) {
    result[id] = { ...defaultBackStyles[id], ...(styles?.[id] || {}) };
  }
  if (!styles) {
    result.backText.font = legacy.backFont || result.backText.font;
    result.backText.size = Number(legacy.backSize) || result.backText.size;
    result.backText.writingMode = legacy.backWritingMode || result.backText.writingMode;
    for (const id of ['backHeadingPreview', 'backSenderPostalPreview', 'backSenderDetailsPreview']) result[id].font = legacy.backFont || result[id].font;
  }
  return result;
}

function applyBackStyles() {
  for (const id of backLayoutFieldIds) {
    const style = currentBackStyles[id] || defaultBackStyles[id];
    const field = document.querySelector(`#${id}`);
    field.style.fontFamily = fontFamilies[style.font] || fontFamilies['dfp-kaisho'];
    field.style.fontSize = `${style.size}px`;
    field.style.color = style.color;
    if (id === 'backSenderPostalPreview') {
      field.classList.toggle('horizontal-format', style.writingMode === 'horizontal');
    } else {
      field.style.writingMode = style.writingMode === 'vertical' ? 'vertical-rl' : 'horizontal-tb';
      field.style.textOrientation = style.writingMode === 'vertical' ? 'upright' : 'mixed';
    }
  }
}

function selectBackFormatTarget(id) {
  if (!currentBackStyles[id]) return;
  activeBackFormatTarget = id;
  document.querySelectorAll('[data-back-format-target]').forEach(button => button.classList.toggle('active', button.dataset.backFormatTarget === id));
  const style = currentBackStyles[id];
  document.querySelector('#backFormatFont').value = style.font;
  document.querySelector('#backFormatSize').value = style.size;
  document.querySelector('#backFormatSizeValue').textContent = `${style.size}px`;
  document.querySelector('#backFormatColor').value = style.color;
  document.querySelector('#backFormatWritingMode').value = style.writingMode;
  setActiveBackLayoutField(id);
}

function splitEmbeddedBackSender(settings) {
  const values = { ...settings };
  if (values.backSenderPostal || values.backSenderDetails || !values.backMessage) return values;
  const lines = String(values.backMessage).replace(/\r/g, '').split('\n');
  const postalIndex = lines.findIndex(line => /〒\s*[0-9０-９]/u.test(line));
  if (postalIndex >= 0) {
    const postalLine = lines[postalIndex].trim();
    const postalMatch = postalLine.match(/〒\s*([0-9０-９ー―－\- ]+)(.*)$/u);
    if (!postalMatch) return values;
    values.backSenderPostal = postalMatch[1].replace(/[０-９]/g, character => String(character.charCodeAt(0) - 0xFEE0)).replace(/\D/g, '');
    const address = postalMatch[2].trim();
    values.backSenderDetails = [address, ...lines.slice(postalIndex + 1).map(line => line.trim()).filter(Boolean)].filter(Boolean).join('\n');
    values.backMessage = lines.slice(0, postalIndex).join('\n').replace(/\s+$/u, '');
    return values;
  }
  const dateIndex = lines.findIndex(line => /令和[八８]年十二月吉日/u.test(line));
  const trailingDetails = dateIndex >= 0 ? lines.slice(dateIndex + 1).map(line => line.trim()).filter(Boolean) : [];
  if (trailingDetails.length >= 3) {
    values.backSenderPostal = '5810854';
    values.backSenderDetails = trailingDetails.join('\n');
    values.backMessage = lines.slice(0, dateIndex + 1).join('\n').replace(/\s+$/u, '');
  }
  return values;
}

let backDesignsChanged = false;
for (const [id, design] of Object.entries(backDesigns)) {
  if (/令和\s*８年.*お歳暮.*お礼状/u.test(String(design.backDesignName || '').replace(/　/g, ' '))) {
    const migrated = splitEmbeddedBackSender(design);
    if (migrated.backSenderPostal !== design.backSenderPostal || migrated.backSenderDetails !== design.backSenderDetails) {
      backDesigns[id] = migrated;
      backDesignsChanged = true;
    }
  }
}
if (backDesignsChanged) localStorage.setItem('hagakiBackDesigns', JSON.stringify(backDesigns));
const backBackgrounds = {
  reference: 'assets/backgrounds/reference-newyear-card.png',
  nandina: 'assets/backgrounds/winter-nandina.png',
  plum: 'assets/backgrounds/white-plum.png',
  camellia: 'assets/backgrounds/winter-camellia.png'
};
const backBackgroundDescriptions = {
  none: '背景画像を使用しません。文字だけの、すっきりした仕上がりです。',
  reference: '提供されたPDFの年賀状を、縦はがき全面に配置します。見本の文字と絵柄をそのまま使用します。',
  nandina: '年末年始らしく華やかな水彩画です。南天と淡雪を左下中心に配置し、本文の余白を生かします。',
  plum: '白梅と薄い金彩の上品な水彩画です。左上と左下の角を飾り、改まったご挨拶にも向いています。',
  camellia: '寒椿と霞の落ち着いた水彩画です。下部から左側を彩り、静かな冬らしさを表現します。'
};
for (const id of backIds) {
  const element = document.querySelector(`#${id}`);
  if (backSettings[id] !== undefined) element.value = backSettings[id];
}

function renderBack() {
  const heading = document.querySelector('#backHeading').value;
  const message = document.querySelector('#backMessage').value;
  const previewMessage = message.replace(/^(?:[ \t\u3000]*\r?\n)+/, '');
  const align = document.querySelector('#backAlign').value;
  const rightMargin = document.querySelector('#backRightMargin').value;
  const background = document.querySelector('#backBackground').value;
  const backgroundOpacity = document.querySelector('#backBackgroundOpacity').value;
  const senderPostal = document.querySelector('#backSenderPostal').value.replace(/[０-９]/g, character => String(character.charCodeAt(0) - 0xFEE0)).replace(/\D/g, '');
  const senderDetails = document.querySelector('#backSenderDetails').value;
  const text = document.querySelector('#backText');
  const postcard = document.querySelector('#backPostcard');
  const backgroundLayer = document.querySelector('#backBackgroundLayer');
  document.querySelector('#backHeadingPreview').textContent = heading;
  document.querySelector('#backHeadingPreview').hidden = !heading.trim();
  document.querySelector('#backMessagePreview').textContent = previewMessage;
  document.querySelector('#backSenderPostalFirst').textContent = senderPostal.slice(0, 3);
  document.querySelector('#backSenderPostalLast').textContent = senderPostal.slice(3, 7);
  document.querySelector('#backSenderDetailsPreview').textContent = senderDetails;
  document.querySelector('#backSenderPostalPreview').hidden = !senderPostal;
  document.querySelector('#backSenderDetailsPreview').hidden = !senderDetails.trim();
  text.style.textAlign = align;
  text.style.paddingRight = `${rightMargin}mm`;
  applyBackStyles();
  if (backBackgrounds[background]) backgroundLayer.src = backBackgrounds[background];
  else backgroundLayer.removeAttribute('src');
  backgroundLayer.classList.toggle('reference-rotated', background === 'reference');
  backgroundLayer.style.opacity = String(Number(backgroundOpacity) / 100);
  document.querySelector('#backBackgroundDescription').textContent = backBackgroundDescriptions[background] || '';
  document.querySelector('#backRightMarginValue').textContent = `${rightMargin}mm`;
  document.querySelector('#backBackgroundOpacityValue').textContent = `${backgroundOpacity}%`;
  applyBackLayout(currentBackLayout);
  localStorage.setItem('hagakiBack', JSON.stringify({ ...Object.fromEntries(backIds.map(id => [id, document.querySelector(`#${id}`).value])), backLayout: captureBackLayout(), backStyles: currentBackStyles }));
}

function autoBreakJapaneseText(source) {
  const normalized = source.replace(/\r\n?/g, '\n').replace(/^(?:[ \t\u3000]*\n)+/, '').trim();
  const closingMatch = normalized.match(/(敬具|敬白|草々)/u);
  const closingIndex = closingMatch ? closingMatch.index : -1;
  const closingWord = closingMatch ? closingMatch[1] : '';
  const bodySource = closingIndex >= 0 ? normalized.slice(0, closingIndex) : normalized;
  const signatureSource = closingIndex >= 0 ? normalized.slice(closingIndex + closingWord.length) : '';
  let body = bodySource.replace(/[\n \t\u3000]+/g, '');
  const output = [];
  const greeting = body.match(/^(拝啓|謹啓|前略)/u);
  if (greeting) {
    output.push(greeting[1]);
    body = body.slice(greeting[1].length);
  }
  if (body.trim()) output.push(body.trim());
  if (closingWord) output.push(closingWord);
  const signatureLines = signatureSource.split(/\n+/).map(line => line.trim()).filter(Boolean);
  output.push(...signatureLines);
  return output.join('\n');
}

function renderBackDesignList() {
  const entries = Object.entries(backDesigns).sort((a, b) => String(b[1].savedAt).localeCompare(String(a[1].savedAt)));
  document.querySelector('#savedBackList').innerHTML = entries.length ? entries.map(([id, design]) => `<div class="saved-back-item"><div><strong>${escapeHtml(design.backDesignName || '名称なし')}</strong><small>${escapeHtml((design.backMessage || '').replace(/\s+/g, ' ').slice(0, 40) || '本文なし')}</small></div><button class="open-back-design" data-design-id="${escapeHtml(id)}">開く</button></div>`).join('') : '<div class="no-saved-designs">保存済みの内容はまだありません。</div>';
}

function setBackFields(settings) {
  const defaults = { backDesignName:'', backHeading:'', backMessage:'', backSenderPostal:'', backSenderDetails:'', backFont:'dfp-kaisho', backSize:'18', backAlign:'start', backWritingMode:'vertical', backRightMargin:'10', backBackground:'none', backBackgroundOpacity:'75' };
  const values = { ...defaults, ...splitEmbeddedBackSender(settings) };
  currentBackLayout = cloneBackLayout(settings?.backLayout || defaultBackLayout);
  currentBackStyles = normalizeBackStyles(settings?.backStyles, values);
  document.querySelector('#backPostcard').classList.remove('back-layout-editing');
  document.querySelector('#toggleBackLayoutEditor').textContent = 'レイアウト編集';
  document.querySelector('#backHeadingPreset').value = '';
  setActiveBackLayoutField(null);
  if (values.backAlign === 'left') values.backAlign = 'start';
  if (values.backAlign === 'right') values.backAlign = 'end';
  backIds.forEach(id => { document.querySelector(`#${id}`).value = values[id] ?? ''; });
  renderBack();
  selectBackFormatTarget('backText');
  requestAnimationFrame(() => applyBackLayout(currentBackLayout));
}

document.querySelector('#newBackDesign').addEventListener('click', () => {
  currentBackDesignId = null;
  setBackFields({});
  showPage('back');
});

document.querySelector('#savedBackList').addEventListener('click', event => {
  const button = event.target.closest('.open-back-design');
  if (!button) return;
  currentBackDesignId = button.dataset.designId;
  setBackFields(backDesigns[currentBackDesignId] || {});
  showPage('back');
});

document.querySelector('#saveBackDesign').addEventListener('click', () => {
  const settings = Object.fromEntries(backIds.map(id => [id, document.querySelector(`#${id}`).value]));
  settings.backLayout = captureBackLayout();
  settings.backStyles = currentBackStyles;
  if (!settings.backDesignName.trim()) settings.backDesignName = `裏面 ${new Date().toLocaleDateString('ja-JP')}`;
  document.querySelector('#backDesignName').value = settings.backDesignName;
  const id = currentBackDesignId || `back-${Date.now()}`;
  currentBackDesignId = id;
  backDesigns[id] = { ...settings, savedAt: new Date().toISOString() };
  localStorage.setItem('hagakiBackDesigns', JSON.stringify(backDesigns));
  const status = document.querySelector('#backSaveStatus');
  status.textContent = '保存しました';
  setTimeout(() => { status.textContent = '自動保存'; }, 1800);
});
backIds.forEach(id => document.querySelector(`#${id}`).addEventListener('input', renderBack));
document.querySelector('#addBackHeading').addEventListener('click', () => {
  const preset = document.querySelector('#backHeadingPreset').value;
  if (preset) document.querySelector('#backHeading').value = preset;
  renderBack();
  selectBackFormatTarget('backHeadingPreview');
});
document.querySelector('#backFormatTargets').addEventListener('click', event => {
  const button = event.target.closest('[data-back-format-target]');
  if (button) selectBackFormatTarget(button.dataset.backFormatTarget);
});
for (const id of ['backFormatFont', 'backFormatSize', 'backFormatColor', 'backFormatWritingMode']) {
  document.querySelector(`#${id}`).addEventListener('input', () => {
    const style = currentBackStyles[activeBackFormatTarget];
    style.font = document.querySelector('#backFormatFont').value;
    style.size = Number(document.querySelector('#backFormatSize').value);
    style.color = document.querySelector('#backFormatColor').value;
    style.writingMode = document.querySelector('#backFormatWritingMode').value;
    if (activeBackFormatTarget === 'backHeadingPreview') {
      const geometry = currentBackLayout.backHeadingPreview || { ...defaultBackLayout.backHeadingPreview };
      if (style.writingMode === 'horizontal' && geometry.w < .2) currentBackLayout.backHeadingPreview = { x: .10, y: .04, w: .80, h: .08 };
      if (style.writingMode === 'vertical' && geometry.w >= .2) currentBackLayout.backHeadingPreview = { ...defaultBackLayout.backHeadingPreview };
    }
    if (activeBackFormatTarget === 'backSenderPostalPreview') {
      const geometry = currentBackLayout.backSenderPostalPreview || { ...defaultBackLayout.backSenderPostalPreview };
      if (style.writingMode === 'horizontal' && geometry.w < .2) currentBackLayout.backSenderPostalPreview = { x: .08, y: .90, w: .32, h: .06 };
      if (style.writingMode === 'vertical' && geometry.w >= .2) currentBackLayout.backSenderPostalPreview = { ...defaultBackLayout.backSenderPostalPreview };
    }
    document.querySelector('#backFormatSizeValue').textContent = `${style.size}px`;
    if (activeBackFormatTarget === 'backText') {
      document.querySelector('#backFont').value = style.font;
      document.querySelector('#backSize').value = style.size;
      document.querySelector('#backWritingMode').value = style.writingMode;
    }
    applyBackLayout(currentBackLayout);
    renderBack();
  });
}
document.querySelector('#toggleBackLayoutEditor').addEventListener('click', () => {
  const postcard = document.querySelector('#backPostcard');
  const editing = postcard.classList.toggle('back-layout-editing');
  document.querySelector('#toggleBackLayoutEditor').textContent = editing ? '編集を終了' : 'レイアウト編集';
  if (!editing) {
    currentBackLayout = captureBackLayout();
    setActiveBackLayoutField(null);
    renderBack();
  }
});

for (const id of backLayoutFieldIds) {
  const field = document.querySelector(`#${id}`);
  field.addEventListener('pointerdown', event => {
    const postcard = document.querySelector('#backPostcard');
    if (!postcard.classList.contains('back-layout-editing')) return;
    selectBackFormatTarget(id);
    const rect = field.getBoundingClientRect();
    if (rect.right - event.clientX < 18 && rect.bottom - event.clientY < 18) return;
    event.preventDefault();
    field.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startY = event.clientY;
    const startLeft = field.offsetLeft;
    const startTop = field.offsetTop;
    const postcardRect = postcard.getBoundingClientRect();
    const displayScaleX = postcardRect.width / postcard.clientWidth || 1;
    const displayScaleY = postcardRect.height / postcard.clientHeight || 1;
    const move = moveEvent => {
      // A saved field may be wider than the postcard or partly outside it.
      // Keep a small grab area visible instead of collapsing the movement range.
      const grabSize = 24;
      const minLeft = grabSize - field.offsetWidth;
      const maxLeft = postcard.clientWidth - grabSize;
      const minTop = grabSize - field.offsetHeight;
      const maxTop = postcard.clientHeight - grabSize;
      const nextLeft = startLeft + (moveEvent.clientX - startX) / displayScaleX;
      const nextTop = startTop + (moveEvent.clientY - startY) / displayScaleY;
      field.style.left = `${Math.max(minLeft, Math.min(maxLeft, nextLeft))}px`;
      field.style.top = `${Math.max(minTop, Math.min(maxTop, nextTop))}px`;
    };
    const stop = () => {
      currentBackLayout = captureBackLayout();
      field.removeEventListener('pointermove', move);
      field.removeEventListener('pointerup', stop);
      field.removeEventListener('pointercancel', stop);
    };
    field.addEventListener('pointermove', move);
    field.addEventListener('pointerup', stop);
    field.addEventListener('pointercancel', stop);
  });
  field.addEventListener('pointerup', () => { currentBackLayout = captureBackLayout(); });
}
document.querySelector('#clearBack').addEventListener('click', () => {
  setBackFields({ backDesignName: document.querySelector('#backDesignName').value });
});
document.querySelector('#autoBreakBack').addEventListener('click', () => {
  const input = document.querySelector('#backMessage');
  input.value = autoBreakJapaneseText(input.value);
  renderBack();
  const status = document.querySelector('#autoBreakStatus');
  status.textContent = '本文を整え、差出人情報を残しました';
  setTimeout(() => { status.textContent = ''; }, 3000);
});
document.querySelector('#printBack').addEventListener('click', () => openPrintWizard('back'));
renderBack();
selectBackFormatTarget('backText');
renderBackDesignList();

const addressForm = document.querySelector('#addressForm');
const addressSaveStatus = document.querySelector('#saveStatus');
let savedAddressFormValues;
const readAddressForm = () => Object.fromEntries(
  [...new FormData(addressForm)].map(([key, value]) => [key, value.trim()])
);
const addressFieldMap = {
  type: '区分', postal: '郵便番号', address1: '住所1', address2: '住所2',
  company: '会社名', role1: '役職1', role2: '役職2', name1: '氏名1', title1: '敬称1',
  name2: '氏名2', title2: '敬称2'
};

function setAddressFormMode(editing) {
  document.querySelector('#addressFormTitle').textContent = editing ? '住所録を修正する' : '住所録を追加する';
  document.querySelector('#addressFormSubmit').textContent = editing ? '修正内容を保存する' : 'この住所を登録する';
  document.querySelector('#addressFormNew').hidden = !editing;
  const back = document.querySelector('#addressFormBack');
  back.dataset.page = editing ? 'list' : 'home';
  back.textContent = editing ? '← 住所録一覧へ戻る' : '← トップへ戻る';
}

function prepareAddressFormForCreate() {
  clearTimeout(postalLookupTimer);
  postalLookupSequence++;
  editingAddressId = null;
  addressForm.reset();
  delete addAddress1.dataset.postalAutoFilled;
  setAddressFormMode(false);
  document.querySelector('#saveStatus').textContent = '';
  setPostalLookupStatus();
}

document.querySelector('#addressFormNew').addEventListener('click', () => {
  if (JSON.stringify(readAddressForm()) !== savedAddressFormValues) {
    addressSaveStatus.textContent = '未保存の変更があります。「修正内容を保存する」を押してから次へ進んでください。';
    return;
  }
  prepareAddressFormForCreate();
  addressForm.elements.type.focus();
});

function openAddressEditor(id) {
  const address = addresses.find(item => item['宛名ID'] === id);
  if (!address) return;
  clearTimeout(postalLookupTimer);
  postalLookupSequence++;
  delete addAddress1.dataset.postalAutoFilled;
  editingAddressId = id;
  for (const [fieldName, addressKey] of Object.entries(addressFieldMap)) {
    const defaultValue = fieldName.startsWith('title') ? '様' : fieldName === 'type' ? '個人' : '';
    const storedValue = fieldName === 'role1' ? getRole1(address) : fieldName === 'role2' ? getRole2(address) : address[addressKey];
    addressForm.elements[fieldName].value = storedValue || defaultValue;
  }
  setAddressFormMode(true);
  savedAddressFormValues = JSON.stringify(readAddressForm());
  document.querySelector('#saveStatus').textContent = '';
  setPostalLookupStatus();
  showPage('add');
}

function nextAddressId() {
  const max = addresses.reduce((value, address) => {
    const match = String(address['宛名ID'] || '').match(/^A(\d+)$/i);
    return match ? Math.max(value, Number(match[1])) : value;
  }, 0);
  return `A${String(max + 1).padStart(4, '0')}`;
}

addressForm.addEventListener('submit', event => {
  event.preventDefault();
  const values = readAddressForm();
  const existingIndex = editingAddressId ? addresses.findIndex(item => item['宛名ID'] === editingAddressId) : -1;
  const existing = addresses[existingIndex];
  // Allow incomplete legacy records to be repaired one field at a time.
  const nameRequired = !existing || [existing['会社名'], existing['氏名1']].some(value => String(value ?? '').trim());
  if (nameRequired && !values.company && !values.name1) {
    addressSaveStatus.textContent = '宛名に使う氏名または会社名を入力してください。';
    addressForm.elements.name1.focus();
    return;
  }
  if ((!existing || String(existing['住所1'] ?? '').trim()) && !values.address1) {
    addressSaveStatus.textContent = '住所1を入力してください。';
    addressForm.elements.address1.focus();
    return;
  }
  const record = existingIndex >= 0 ? { ...addresses[existingIndex] } : { '宛名ID': nextAddressId(), '印刷対象': 'はい' };
  for (const [fieldName, addressKey] of Object.entries(addressFieldMap)) record[addressKey] = String(values[fieldName] || '').trim();
  delete record['役職'];
  const updatedAddresses = [...addresses];
  if (existingIndex >= 0) updatedAddresses[existingIndex] = record;
  else updatedAddresses.push(record);
  try {
    localStorage.setItem('hagakiAddresses', JSON.stringify(updatedAddresses));
  } catch {
    addressSaveStatus.textContent = '住所録を保存できませんでした。入力内容は画面に残っています。';
    return;
  }
  addresses = updatedAddresses;
  if (existingIndex < 0) {
    prepareAddressFormForCreate();
    addressSaveStatus.textContent = `${record['宛名ID']} として住所録に登録しました。続けて次の宛先を入力できます。`;
    addressForm.elements.type.focus();
    return;
  }
  clearTimeout(postalLookupTimer);
  postalLookupSequence++;
  savedAddressFormValues = JSON.stringify(values);
  editingAddressId = record['宛名ID'];
  setAddressFormMode(true);
  addressSaveStatus.textContent = `${record['宛名ID']} の修正内容を保存しました。`;
});

const addPostal = document.querySelector('#addPostal');
const addAddress1 = document.querySelector('#addAddress1');
const postalLookupStatus = document.querySelector('#postalLookupStatus');
let postalLookupTimer;
let postalLookupSequence = 0;

function setPostalLookupStatus(message='', type='') {
  postalLookupStatus.textContent = message;
  postalLookupStatus.className = `field-note ${type}`.trim();
}

function requestPostalAddress(zipcode) {
  return new Promise((resolve, reject) => {
    const callbackName = `__postalLookup_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const script = document.createElement('script');
    const timeout = setTimeout(() => finish(new Error('住所検索がタイムアウトしました。')), 8000);
    function finish(error, result) {
      clearTimeout(timeout);
      script.remove();
      delete window[callbackName];
      if (error) reject(error); else resolve(result);
    }
    window[callbackName] = result => finish(null, result);
    script.onerror = () => finish(new Error('郵便番号検索サービスに接続できません。'));
    script.src = `https://zipcloud.ibsnet.co.jp/api/search?zipcode=${encodeURIComponent(zipcode)}&limit=1&callback=${encodeURIComponent(callbackName)}`;
    document.head.appendChild(script);
  });
}

async function lookupPostalAddress() {
  const digits = addPostal.value.replace(/\D/gu, '');
  if (digits.length !== 7) {
    setPostalLookupStatus(digits.length ? '郵便番号を7桁入力してください。' : '');
    return;
  }
  const sequence = ++postalLookupSequence;
  setPostalLookupStatus('住所を検索しています…');
  try {
    const result = await requestPostalAddress(digits);
    if (sequence !== postalLookupSequence) return;
    const item = result.results?.[0];
    if (!item) {
      setPostalLookupStatus('該当する住所が見つかりません。', 'error');
      return;
    }
    const address = `${item.address1 || ''}${item.address2 || ''}${item.address3 || ''}`;
    if (!addAddress1.value.trim() || addAddress1.dataset.postalAutoFilled === 'true') {
      addAddress1.value = address;
      addAddress1.dataset.postalAutoFilled = 'true';
      setPostalLookupStatus('住所1へ自動入力しました。', 'success');
    } else {
      setPostalLookupStatus('住所1は入力済みのため変更していません。');
    }
  } catch (error) {
    if (sequence === postalLookupSequence) setPostalLookupStatus(error.message, 'error');
  }
}

addPostal.addEventListener('input', () => {
  postalLookupSequence++;
  clearTimeout(postalLookupTimer);
  postalLookupTimer = setTimeout(lookupPostalAddress, 450);
});
addPostal.addEventListener('blur', () => {
  const digits = addPostal.value.replace(/\D/gu, '');
  if (digits.length === 7) addPostal.value = `${digits.slice(0, 3)}-${digits.slice(3)}`;
  lookupPostalAddress();
});
addAddress1.addEventListener('input', () => { delete addAddress1.dataset.postalAutoFilled; });

const backupKeys = [
  'hagakiAddresses', 'hagakiSenders', 'hagakiLayout', 'hagakiConfirmedLayouts',
  'hagakiLayoutTemplates', 'hagakiPrinterSettings', 'hagakiBack', 'hagakiBackDesigns',
  'hagakiBackAlignV2', 'hagakiBackRightMarginV3', 'hagakiBackVerticalLayoutV4'
];

document.querySelector('#exportBackup').addEventListener('click', () => {
  const data = Object.fromEntries(backupKeys.filter(key => localStorage.getItem(key) !== null).map(key => [key, JSON.parse(localStorage.getItem(key))]));
  const payload = { app: 'hagaki-address-app', version: 1, exportedAt: new Date().toISOString(), data };
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  link.download = `はがき宛名印刷バックアップ_${new Date().toISOString().slice(0, 10).replaceAll('-', '')}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
  document.querySelector('#backupStatus').textContent = 'バックアップを書き出しました。';
});

document.querySelector('#backupFileInput').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  const status = document.querySelector('#backupStatus');
  try {
    const payload = JSON.parse(await file.text());
    if (payload.app !== 'hagaki-address-app' || !payload.data || typeof payload.data !== 'object') throw new Error('このアプリのバックアップファイルではありません。');
    for (const key of backupKeys) if (Object.hasOwn(payload.data, key)) localStorage.setItem(key, JSON.stringify(payload.data[key]));
    status.textContent = 'バックアップを読み込みました。画面を再読み込みします。';
    setTimeout(() => location.reload(), 700);
  } catch (error) {
    status.textContent = `読み込みに失敗しました：${error.message}`;
  } finally { event.target.value = ''; }
});

const connectionStatus = document.querySelector('#connectionStatus');
function updateConnectionStatus() {
  connectionStatus.textContent = navigator.onLine ? 'オンライン' : 'オフライン利用中';
  connectionStatus.classList.toggle('offline', !navigator.onLine);
}
window.addEventListener('online', updateConnectionStatus);
window.addEventListener('offline', updateConnectionStatus);
updateConnectionStatus();

let installPrompt;
const installButton = document.querySelector('#installApp');
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  installButton.hidden = false;
});
installButton.addEventListener('click', async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  installButton.hidden = true;
});
window.addEventListener('appinstalled', () => { installButton.hidden = true; });

const appUpdateButton = document.querySelector('#appUpdate');
const currentAppScript = document.querySelector('#appScript').getAttribute('src');
let checkingAppUpdate = false;

async function checkAppUpdate() {
  if (!navigator.onLine || checkingAppUpdate || !appUpdateButton.hidden) return;
  checkingAppUpdate = true;
  try {
    const response = await fetch('./index.html?app-update-check=1', { cache: 'no-store' });
    if (!response.ok) return;
    const latestPage = new DOMParser().parseFromString(await response.text(), 'text/html');
    const latestScript = latestPage.querySelector('#appScript')?.getAttribute('src');
    if (latestScript && latestScript !== currentAppScript) appUpdateButton.hidden = false;
  } catch {
    // An offline or failed check can be retried when the app regains focus.
  } finally {
    checkingAppUpdate = false;
  }
}

appUpdateButton.addEventListener('click', () => location.reload());
window.addEventListener('load', checkAppUpdate);
window.addEventListener('focus', checkAppUpdate);
window.addEventListener('online', checkAppUpdate);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) checkAppUpdate();
});
setInterval(() => {
  if (!document.hidden) checkAppUpdate();
}, 15000);

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./service-worker.js').catch(error => console.warn('オフライン機能を開始できませんでした。', error)));
}
