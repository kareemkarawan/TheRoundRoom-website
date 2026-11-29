/**
 * FILE: renderMenu.js
 * PURPOSE: Fetches menu items from API and renders them to the DOM with combo support.
 *
 * NOTES:
 * - Fetches combined live data from /.netlify/functions/menu-data
 * - Fetches live menu data without reusing cached responses
 * - Stores menu items globally in window._rrMenuItems for combo dropdowns
 * - Dynamically imports MenuItem model, falls back to inline HTML if import fails
 * - Categories map to DOM containers: bagels→bagelMenu, schmears→schmearMenu, desserts→dessertMenu
 * - Restores cart quantities from localStorage on load
 * - Handles combo item separately with bagel/schmear selection dropdowns
 * - Uses delegated click handler for +/- quantity buttons
 * - Shows loading indicator with retry button on error
 */

window._rrMenuItems = [];

const MENU_PINCODE_KEY = 'rr_menu_pincode';
const ASSET_VERSION = new URL(import.meta.url).searchParams.get('v');
let currentMenuItems = null;
let currentComboSettings = null;

function versionLocalAssetUrl(value) {
  if (
    !ASSET_VERSION ||
    typeof value !== 'string' ||
    !/^(?:\.\/|\/)?(?:images|webpimages|videos|fonts)\//.test(value)
  ) {
    return value;
  }

  const url = new URL(value, document.baseURI);
  url.searchParams.set('v', ASSET_VERSION);
  return `${url.pathname}${url.search}${url.hash}`;
}

function normalizeAllowedPincodes(value) {
  if (!value) return [];
  const values = Array.isArray(value) ? value : [value];
  return [...new Set(values
    .flatMap(v => String(v).split(',') || [])
    .map(v => String(v).trim())
    .filter(Boolean))];
}

function getSelectedPincode() {
  return (localStorage.getItem(MENU_PINCODE_KEY) || '').trim();
}

function updatePincodeControl() {
  const control = document.getElementById('menuPincodeControl');
  const value = document.getElementById('menuCurrentPincode');
  const selectedPincode = getSelectedPincode();

  if (!control || !value) return;
  value.textContent = selectedPincode;
  control.hidden = !selectedPincode;

  if (!control.dataset.bound) {
    control.dataset.bound = 'true';
    control.addEventListener('click', () => {
      const gate = ensurePincodeGate();
      const input = gate.querySelector('#menuPincodeInput');
      const error = gate.querySelector('#menuPincodeError');
      const entryState = gate.querySelector('#pincodeEntryState');
      const unavailableState = gate.querySelector('#pincodeUnavailableState');
      const title = entryState?.querySelector('h3');
      const description = entryState?.querySelector('p');
      const submitLabel = gate.querySelector('.pincode-submit-label');

      if (input) input.value = getSelectedPincode();
      if (error) error.classList.remove('visible');
      if (entryState) entryState.style.display = 'block';
      if (unavailableState) unavailableState.style.display = 'none';
      if (title) title.textContent = 'Change your pincode';
      if (description) description.textContent = 'Enter a new delivery pincode to update what is available in your area.';
      if (submitLabel) submitLabel.textContent = 'Update pincode';
      gate.classList.add('active');
      input?.focus();
    });
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isItemAvailableForPincode(item, selectedPincode) {
  if (!selectedPincode) return true;
  const allowedPincodes = normalizeAllowedPincodes(item?.allowedPincodes || item?.availablePincodes || []);
  if (allowedPincodes.length === 0) return true;
  return allowedPincodes.includes(String(selectedPincode));
}

async function renderCombo(menuItems, comboSettings) {
  const comboSection = document.getElementById('comboSection');
  const comboContainer = document.getElementById('comboContainer');
  if (!comboSection || !comboContainer) return;

  try {
    if (!comboSettings || !comboSettings.isAvailable || comboSettings.price <= 0) {
      comboSection.style.display = 'none';
      return;
    }

    const selectedPincode = getSelectedPincode();
    const comboAllowedPincodes = normalizeAllowedPincodes(comboSettings.allowedPincodes || comboSettings.availablePincodes || []);
    const isPincodeBlocked = !!selectedPincode && comboAllowedPincodes.length > 0 && !comboAllowedPincodes.includes(String(selectedPincode));

    const availableBagels = menuItems.filter(item =>
      item.category?.toLowerCase() === 'bagels' &&
      item.isAvailable !== false &&
      comboSettings.availableBagels.includes(item.id) &&
      isItemAvailableForPincode(item, selectedPincode)
    );
    const availableSchmears = menuItems.filter(item =>
      item.category?.toLowerCase() === 'schmears' &&
      item.isAvailable !== false &&
      comboSettings.availableSchmears.includes(item.id) &&
      isItemAvailableForPincode(item, selectedPincode)
    );

    const comboDescription = (comboSettings.description || '').trim();
    const comboImageUrl = typeof comboSettings.imageUrl === 'string' ? comboSettings.imageUrl.trim() : '';

    const comboPrice = comboSettings.price;
    window._rrComboPrice = comboPrice;
    const priceHTML = `₹${Number(comboPrice).toFixed(2)}`;

    if (isPincodeBlocked || availableBagels.length === 0 || availableSchmears.length === 0) {
      comboContainer.innerHTML = '';
      comboSection.style.display = 'none';
      return;
    }

    comboContainer.innerHTML = `
      <div class="combo-item" data-id="combo_bagel_schmear" data-name="Bagel & Schmear Sandwich" data-price="${comboPrice}">
        ${comboImageUrl ? `<img class="combo-image" src="${escapeHtml(versionLocalAssetUrl(comboImageUrl))}" alt="Bagel and schmear sandwich" loading="lazy">` : ''}
        ${comboDescription ? `<p class="combo-description">${escapeHtml(comboDescription)}</p>` : ''}
        <div class="combo-selectors">
          <div class="combo-selector-group">
            <label for="comboBagelSelect">Choose your bagel for the sandwich:</label>
            <select id="comboBagelSelect" class="combo-select" data-type="bagel">
              <option value="">Select a bagel</option>
              ${availableBagels.map(b => `<option value="${b.id}" data-name="${b.name}">${b.name}</option>`).join('')}
            </select>
          </div>
          <div class="combo-selector-group">
            <label for="comboSchmearSelect">Choose the schmear to add inside:</label>
            <select id="comboSchmearSelect" class="combo-select" data-type="schmear">
              <option value="">Select a schmear</option>
              ${availableSchmears.map(s => `<option value="${s.id}" data-name="${s.name}">${s.name}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="combo-info">
          <p class="combo-price">${priceHTML}</p>
          <div class="combo-controls">
            <button class="qty-btn combo-minus" data-id="combo_bagel_schmear" disabled>−</button>
            <span class="qty combo-qty" data-id="combo_bagel_schmear">1</span>
            <button class="qty-btn combo-plus" data-id="combo_bagel_schmear" disabled>+</button>
          </div>
        </div>
        <button class="combo-confirm-btn" disabled>Add to Cart</button>
      </div>
    `;

    comboSection.style.display = 'block';

    const comboMinusBtn = comboContainer.querySelector('.combo-minus');
    const comboPlusBtn = comboContainer.querySelector('.combo-plus');
    const comboQtyEl = comboContainer.querySelector('.combo-qty');
    const confirmBtn = comboContainer.querySelector('.combo-confirm-btn');
    const bagelSelect = document.getElementById('comboBagelSelect');
    const schmearSelect = document.getElementById('comboSchmearSelect');

    function updateComboButtons() {
      const bagelSelected = bagelSelect && bagelSelect.value;
      const schmearSelected = schmearSelect && schmearSelect.value;
      const qty = parseInt(comboQtyEl.textContent) || 1;
      const bothSelected = bagelSelected && schmearSelected;

      comboPlusBtn.disabled = !bothSelected;
      comboMinusBtn.disabled = !bothSelected || qty <= 1;
      confirmBtn.disabled = !bothSelected;
    }

    function resetComboSelector() {
      bagelSelect.value = '';
      schmearSelect.value = '';
      comboQtyEl.textContent = '1';
      updateComboButtons();
    }

    bagelSelect.addEventListener('change', updateComboButtons);
    schmearSelect.addEventListener('change', updateComboButtons);

    comboPlusBtn.addEventListener('click', () => {
      if (comboPlusBtn.disabled) return;
      let qty = parseInt(comboQtyEl.textContent) || 1;
      qty++;
      comboQtyEl.textContent = qty;
      updateComboButtons();
    });

    comboMinusBtn.addEventListener('click', () => {
      let qty = parseInt(comboQtyEl.textContent) || 1;
      qty = Math.max(1, qty - 1);
      comboQtyEl.textContent = qty;
      updateComboButtons();
    });

    confirmBtn.addEventListener('click', () => {
      if (confirmBtn.disabled) return;

      const bagelId = bagelSelect.value;
      const schmearId = schmearSelect.value;
      const bagelName = bagelSelect.selectedOptions[0]?.dataset?.name || '';
      const schmearName = schmearSelect.selectedOptions[0]?.dataset?.name || '';
      const qty = parseInt(comboQtyEl.textContent) || 1;
      const price = parseFloat(comboContainer.querySelector('.combo-item').dataset.price);

      if (typeof addComboToCart === 'function') {
        addComboToCart(bagelId, bagelName, schmearId, schmearName, qty, price);
      }

      resetComboSelector();
    });

    updateComboButtons();

  } catch (err) {
    console.warn('Failed to load combo settings', err);
    comboSection.style.display = 'none';
  }
}

function renderCarbiesSandwich(menuItems, comboSettings) {
  const container = document.getElementById('carbiesSandwichContainer');
  if (!container) return;

  const defaults = {
    sectionTitle: 'The Round Room x Carbies',
    title: 'The Carbies Combo',
    description: '',
    price: 0,
    isAvailable: false,
    availableBagels: [],
    availableSchmears: [],
    bagelLabel: 'Choose your bagel:',
    bagelPlaceholder: 'Select a bagel',
    buttonLabel: 'Add to Cart',
    allowedPincodes: []
  };
  const settings = { ...defaults, ...(comboSettings.carbiesSandwich || {}) };
  settings.availableBagels = Array.isArray(settings.availableBagels) ? settings.availableBagels : [];
  settings.availableSchmears = Array.isArray(settings.availableSchmears) ? settings.availableSchmears : [];
  const sectionTitle = document.getElementById('carbiesSectionTitle');
  if (sectionTitle) sectionTitle.textContent = settings.sectionTitle || defaults.sectionTitle;

  if (!settings.isAvailable || Number(settings.price) <= 0) {
    container.style.display = 'none';
    container.innerHTML = '';
    updateCarbiesSectionVisibility();
    return;
  }

  const selectedPincode = getSelectedPincode();
  const allowedPincodes = normalizeAllowedPincodes(settings.allowedPincodes || []);
  if (selectedPincode && allowedPincodes.length > 0 && !allowedPincodes.includes(selectedPincode)) {
    container.style.display = 'none';
    container.innerHTML = '';
    updateCarbiesSectionVisibility();
    return;
  }
  const availableBagels = menuItems.filter(item =>
    item.category?.toLowerCase() === 'bagels' &&
    item.isAvailable !== false &&
    settings.availableBagels.includes(item.id) &&
    isItemAvailableForPincode(item, selectedPincode)
  );
  const selectedSchmear = menuItems.find(item =>
    item.id === settings.availableSchmears[0] &&
    item.category?.toLowerCase() === 'carbies' &&
    item.isAvailable !== false &&
    isItemAvailableForPincode(item, selectedPincode)
  );
  if (availableBagels.length === 0 || !selectedSchmear) {
    container.innerHTML = '';
    container.style.display = 'none';
    updateCarbiesSectionVisibility();
    return;
  }

  const selectorId = 'carbiesSandwich';
  container.innerHTML = `
    <div class="combo-item" data-id="${selectorId}" data-name="${escapeHtml(settings.title || defaults.title)}" data-price="${Number(settings.price)}">
      <h3 class="combo-title">${escapeHtml(settings.title || defaults.title)}</h3>
      ${settings.description ? `<p class="combo-description">${escapeHtml(settings.description)}</p>` : ''}
      <div class="combo-selectors">
        <div class="combo-selector-group">
          <label for="${selectorId}BagelSelect">${escapeHtml(settings.bagelLabel || defaults.bagelLabel)}</label>
          <select id="${selectorId}BagelSelect" class="combo-select">
            <option value="">${escapeHtml(settings.bagelPlaceholder || defaults.bagelPlaceholder)}</option>
            ${availableBagels.map(item => `<option value="${escapeHtml(item.id)}" data-name="${escapeHtml(item.name)}">${escapeHtml(item.name)}</option>`).join('')}
          </select>
        </div>
        <div class="combo-selector-group">
          <p class="combo-selector-label">Your schmear:</p>
          <p class="combo-static-value">Carbies Schmear</p>
        </div>
      </div>
      <div class="combo-info">
        <p class="combo-price">₹${Number(settings.price).toFixed(2)}</p>
        <div class="combo-controls">
          <button type="button" class="qty-btn combo-minus" disabled aria-label="Decrease quantity">−</button>
          <span class="qty combo-qty">1</span>
          <button type="button" class="qty-btn combo-plus" disabled aria-label="Increase quantity">+</button>
        </div>
      </div>
      <button type="button" class="combo-confirm-btn" disabled>${escapeHtml(settings.buttonLabel || defaults.buttonLabel)}</button>
    </div>
  `;
  container.style.display = 'block';
  updateCarbiesSectionVisibility();

  const bagelSelect = container.querySelector(`#${selectorId}BagelSelect`);
  const quantity = container.querySelector('.combo-qty');
  const minusButton = container.querySelector('.combo-minus');
  const plusButton = container.querySelector('.combo-plus');
  const confirmButton = container.querySelector('.combo-confirm-btn');

  function updateButtons() {
    const bagelSelected = Boolean(bagelSelect.value);
    const qty = Number.parseInt(quantity.textContent, 10) || 1;
    minusButton.disabled = !bagelSelected || qty <= 1;
    plusButton.disabled = !bagelSelected;
    confirmButton.disabled = !bagelSelected;
  }

  bagelSelect.addEventListener('change', updateButtons);
  plusButton.addEventListener('click', () => {
    if (plusButton.disabled) return;
    quantity.textContent = String((Number.parseInt(quantity.textContent, 10) || 1) + 1);
    updateButtons();
  });
  minusButton.addEventListener('click', () => {
    quantity.textContent = String(Math.max(1, (Number.parseInt(quantity.textContent, 10) || 1) - 1));
    updateButtons();
  });
  confirmButton.addEventListener('click', () => {
    if (confirmButton.disabled || typeof addComboToCart !== 'function') return;
    const bagelName = bagelSelect.selectedOptions[0]?.dataset.name || '';
    const schmearName = selectedSchmear.name;
    const displayName = `${settings.title || defaults.title}: ${bagelName} + ${schmearName}`;
    addComboToCart(
      bagelSelect.value,
      bagelName,
      selectedSchmear.id,
      schmearName,
      Number.parseInt(quantity.textContent, 10) || 1,
      Number(settings.price),
      displayName,
      'carbies_sandwich'
    );
    bagelSelect.value = '';
    quantity.textContent = '1';
    updateButtons();
  });
  updateButtons();
}

function updateCarbiesSectionVisibility() {
  const section = document.getElementById('carbiesSection');
  const schmearMenu = document.getElementById('carbiesSchmearMenu');
  const comboContainer = document.getElementById('carbiesSandwichContainer');
  if (!section || !schmearMenu || !comboContainer) return;

  const hasSchmears = schmearMenu.querySelector('.menu-item') !== null;
  const hasCombo = comboContainer.querySelector('.combo-item') !== null &&
    comboContainer.style.display !== 'none';
  section.style.display = hasSchmears || hasCombo ? 'block' : 'none';
}

// Store current box being selected and available menu items
let currentBoxData = null;
let availableBagels = [];
let availableSchmears = [];
// Store quantities per item: { 'Plain': 2, 'Everything': 1 }
let bagelQuantities = {};
let schmearQuantities = {};

function isBagelBitesBox(box) {
  if (!box) return false;
  if (box.isBagelBites === true) return true;
  const key = `${box.id || ''} ${box.name || ''}`.toLowerCase();
  return key.includes('bagel_bites') || key.includes('bagel bites');
}

function normalizeBoxForPopup(box) {
  if (!isBagelBitesBox(box)) return box;

  const biteCount = Number(box.biteCount);
  const schmearCount = Number(box.schmearCount);

  return {
    ...box,
    isBagelBites: true,
    biteCount: Number.isFinite(biteCount) && biteCount > 0 ? biteCount : 18,
    bagelCount: 0,
    schmearCount: Number.isFinite(schmearCount) && schmearCount >= 0 ? schmearCount : 2
  };
}

function getBoxContentsText(box) {
  if (isBagelBitesBox(box)) {
    const biteCount = Number(box.biteCount);
    const schmearCount = Number(box.schmearCount);
    const safeBiteCount = Number.isFinite(biteCount) && biteCount > 0 ? biteCount : 18;
    const safeSchmearCount = Number.isFinite(schmearCount) && schmearCount >= 0 ? schmearCount : 2;
    console.debug(`[getBoxContentsText] Bagel Bites "${box.name}": biteCount=${box.biteCount} (using ${safeBiteCount}), schmearCount=${box.schmearCount} (using ${safeSchmearCount})`);
    return `${safeBiteCount} bagel bite${safeBiteCount > 1 ? 's' : ''} + ${safeSchmearCount} schmear${safeSchmearCount !== 1 ? 's' : ''}`;
  }

  return `${box.bagelCount} bagel${box.bagelCount > 1 ? 's' : ''} + ${box.schmearCount} schmear${box.schmearCount !== 1 ? 's' : ''}`;
}

function getBoxOptionItems(box, categoryKey, fallbackItems) {
  const allowedIds = Array.isArray(box?.availableBagels || box?.allowedBagels)
    ? (box.availableBagels || box.allowedBagels || [])
    : Array.isArray(box?.availableSchmears || box?.allowedSchmears)
      ? (box.availableSchmears || box.allowedSchmears || [])
      : [];

  const targetKey = categoryKey === 'bagel' ? 'availableBagels' : 'availableSchmears';
  const selectedIds = Array.isArray(box?.[targetKey] || box?.[`allowed${categoryKey === 'bagel' ? 'Bagels' : 'Schmears'}`])
    ? (box?.[targetKey] || box?.[`allowed${categoryKey === 'bagel' ? 'Bagels' : 'Schmears'}`] || [])
    : [];

  const ids = selectedIds.length ? selectedIds : (fallbackItems || []).map(item => item.id);
  if (!ids.length) return fallbackItems || [];

  return (fallbackItems || []).filter(item => ids.includes(item.id));
}

function openBoxPopup(box, boxBagelOptions = null, boxSchmearOptions = null) {
  currentBoxData = normalizeBoxForPopup(box);
  bagelQuantities = {};
  schmearQuantities = {};

  const popup = document.getElementById('boxPopup');
  const bagelGroup = document.getElementById('bagelSelectionGroup');
  const schmearGroup = document.getElementById('schmearSelectionGroup');
  const bagelGrid = document.getElementById('bagelSelections');
  const schmearGrid = document.getElementById('schmearSelections');
  const titleEl = document.getElementById('boxPopupTitle');

  if (!popup) return;

  titleEl.textContent = currentBoxData.name;

  const selectedBagels = boxBagelOptions || getBoxOptionItems(currentBoxData, 'bagel', availableBagels);
  const selectedSchmears = boxSchmearOptions || getBoxOptionItems(currentBoxData, 'schmear', availableSchmears);

  const needsBagelSelection = Number(currentBoxData.bagelCount) > 0;

  if (bagelGroup) {
    bagelGroup.style.display = needsBagelSelection ? '' : 'none';
  }
  if (schmearGroup) {
    schmearGroup.style.display = '';
  }

  bagelGrid.innerHTML = needsBagelSelection
    ? selectedBagels.map(b => `
      <div class="box-selection-item" data-type="bagel" data-name="${b.name}">
        <span class="box-selection-name">${b.name}</span>
        <div class="box-qty-controls">
          <button type="button" class="box-qty-btn minus" data-type="bagel" data-name="${b.name}">−</button>
          <span class="box-qty-value" data-type="bagel" data-name="${b.name}">0</span>
          <button type="button" class="box-qty-btn plus" data-type="bagel" data-name="${b.name}">+</button>
        </div>
      </div>
    `).join('')
    : '';

  schmearGrid.innerHTML = selectedSchmears.map(s => `
    <div class="box-selection-item" data-type="schmear" data-name="${s.name}">
      <span class="box-selection-name">${s.name}</span>
      <div class="box-qty-controls">
        <button type="button" class="box-qty-btn minus" data-type="schmear" data-name="${s.name}">−</button>
        <span class="box-qty-value" data-type="schmear" data-name="${s.name}">0</span>
        <button type="button" class="box-qty-btn plus" data-type="schmear" data-name="${s.name}">+</button>
      </div>
    </div>
  `).join('');

  updateBoxCounters();
  popup.classList.add('active');
  popup.setAttribute('aria-hidden', 'false');
}

function closeBoxPopup() {
  const popup = document.getElementById('boxPopup');
  if (popup) {
    popup.classList.remove('active');
    popup.setAttribute('aria-hidden', 'true');
  }
  currentBoxData = null;
  bagelQuantities = {};
  schmearQuantities = {};
}

function adjustBoxItemQty(type, name, delta) {
  if (!currentBoxData) return;

  const quantities = type === 'bagel' ? bagelQuantities : schmearQuantities;
  const maxCount = type === 'bagel' ? currentBoxData.bagelCount : currentBoxData.schmearCount;
  const currentTotal = Object.values(quantities).reduce((sum, q) => sum + q, 0);
  const currentQty = quantities[name] || 0;
  let newQty = currentQty + delta;

  // Clamp to valid range
  if (newQty < 0) newQty = 0;
  if (delta > 0 && currentTotal >= maxCount) return; // Can't add more

  quantities[name] = newQty;
  if (newQty === 0) delete quantities[name];

  // Update display
  const qtyEl = document.querySelector(`.box-qty-value[data-type="${type}"][data-name="${name}"]`);
  if (qtyEl) qtyEl.textContent = newQty;

  // Highlight row if has qty
  const row = qtyEl?.closest('.box-selection-item');
  if (row) {
    row.classList.toggle('selected', newQty > 0);
  }

  updateBoxCounters();
}

function updateBoxCounters() {
  if (!currentBoxData) return;

  const bagelCounter = document.getElementById('bagelCounter');
  const schmearCounter = document.getElementById('schmearCounter');
  const confirmBtn = document.getElementById('boxConfirmBtn');

  const bagelTotal = Object.values(bagelQuantities).reduce((sum, q) => sum + q, 0);
  const schmearTotal = Object.values(schmearQuantities).reduce((sum, q) => sum + q, 0);
  const needsBagelSelection = Number(currentBoxData.bagelCount) > 0;

  if (bagelCounter && needsBagelSelection) {
    bagelCounter.textContent = `Selected ${bagelTotal} of ${currentBoxData.bagelCount}`;
  }
  if (schmearCounter) {
    schmearCounter.textContent = `Selected ${schmearTotal} of ${currentBoxData.schmearCount}`;
  }

  const bagelOk = !needsBagelSelection || bagelTotal === currentBoxData.bagelCount;
  const schmearOk = schmearTotal === currentBoxData.schmearCount;

  // Update button disabled states
  document.querySelectorAll('.box-qty-btn').forEach(btn => {
    const type = btn.dataset.type;
    const name = btn.dataset.name;
    const isPlus = btn.classList.contains('plus');
    const isMinus = btn.classList.contains('minus');

    const quantities = type === 'bagel' ? bagelQuantities : schmearQuantities;
    const maxCount = type === 'bagel' ? currentBoxData.bagelCount : currentBoxData.schmearCount;
    const currentTotal = Object.values(quantities).reduce((sum, q) => sum + q, 0);
    const currentQty = quantities[name] || 0;

    if (isMinus) {
      btn.disabled = currentQty === 0;
    } else if (isPlus) {
      btn.disabled = maxCount <= 0 || currentTotal >= maxCount;
    }
  });

  if (confirmBtn) {
    confirmBtn.disabled = !(bagelOk && schmearOk);
  }
}

function confirmBoxSelection() {
  if (!currentBoxData) return;

  const bagelTotal = Object.values(bagelQuantities).reduce((sum, q) => sum + q, 0);
  const schmearTotal = Object.values(schmearQuantities).reduce((sum, q) => sum + q, 0);
  const needsBagelSelection = Number(currentBoxData.bagelCount) > 0;

  if (needsBagelSelection && bagelTotal !== currentBoxData.bagelCount) return;
  if (schmearTotal !== currentBoxData.schmearCount) return;

  // Build arrays with quantities (e.g., { 'Plain': 2 } => ['Plain', 'Plain'])
  const selectedBagels = [];
  for (const [name, qty] of Object.entries(bagelQuantities)) {
    for (let i = 0; i < qty; i++) selectedBagels.push(name);
  }
  const selectedSchmears = [];
  for (const [name, qty] of Object.entries(schmearQuantities)) {
    for (let i = 0; i < qty; i++) selectedSchmears.push(name);
  }

  // Add to cart using the script.js function
  if (typeof window.addBoxToCart === 'function') {
    window.addBoxToCart(currentBoxData, selectedBagels, selectedSchmears);
  }

  closeBoxPopup();
}

// Initialize popup event listeners
function initBoxPopup() {
  const popup = document.getElementById('boxPopup');
  if (!popup) return;

  const closeBtn = document.getElementById('boxPopupClose');
  const cancelBtn = document.getElementById('boxCancelBtn');
  const confirmBtn = document.getElementById('boxConfirmBtn');
  const bagelGrid = document.getElementById('bagelSelections');
  const schmearGrid = document.getElementById('schmearSelections');

  if (closeBtn) closeBtn.addEventListener('click', closeBoxPopup);
  if (cancelBtn) cancelBtn.addEventListener('click', closeBoxPopup);
  if (confirmBtn) confirmBtn.addEventListener('click', confirmBoxSelection);

  // Delegated click handlers for qty +/- buttons
  [bagelGrid, schmearGrid].forEach(grid => {
    if (grid) {
      grid.addEventListener('click', e => {
        const btn = e.target.closest('.box-qty-btn');
        if (btn) {
          const type = btn.dataset.type;
          const name = btn.dataset.name;
          const delta = btn.classList.contains('plus') ? 1 : -1;
          adjustBoxItemQty(type, name, delta);
        }
      });
    }
  });

  // Close on overlay click
  popup.addEventListener('click', e => {
    if (e.target === popup) closeBoxPopup();
  });
}

function renderBoxesToDOM(boxes, boxSection, boxContainer) {
  const bagelBitesSection = document.getElementById('bagelBitesSection');
  const bagelBitesContainer = document.getElementById('bagelBitesContainer');
  const selectedPincode = getSelectedPincode();
  const visibleBoxes = boxes.filter(box =>
    !selectedPincode || isItemAvailableForPincode(box, selectedPincode)
  );

  const bagelBitesBoxes = visibleBoxes.filter(isBagelBitesBox);
  const regularBoxes = visibleBoxes.filter(box => !isBagelBitesBox(box));

  console.debug('[renderMenu] Total boxes:', boxes.length, 'Bagel Bites:', bagelBitesBoxes.length, 'Regular:', regularBoxes.length);
  if (bagelBitesBoxes.length > 0) {
    console.debug('[renderMenu] Bagel Bites boxes:', bagelBitesBoxes.map(b => ({ id: b.id, name: b.name, isBagelBites: b.isBagelBites, biteCount: b.biteCount })));
  }

  const renderBoxCards = (target, targetBoxes) => {
    if (!target) return;
    target.innerHTML = targetBoxes.map(box => {
      const isBites = isBagelBitesBox(box);
      const biteCount = isBites ? (Number(box.biteCount) || 18) : 0;
      const bagelCount = isBites ? 0 : (Number(box.bagelCount) || 0);
      const schmearCount = Number(box.schmearCount) || 0;
      return `
    <div class="menu-item box-item" data-id="${box.id}" data-name="${box.name}" data-price="${box.price}" data-bagels="${bagelCount}" data-bites="${biteCount}" data-schmears="${schmearCount}" data-is-box="true" data-is-bagel-bites="${isBites}">
      ${box.imageUrl ? `<img src="${versionLocalAssetUrl(box.imageUrl)}" alt="${box.name}" loading="lazy">` : ''}
      <div class="menu-item-info">
        <h3>${box.name}</h3>
        <p class="box-contents">${getBoxContentsText(box)}</p>
        ${box.description ? `<p class="box-desc">${box.description}</p>` : ''}
        <p class="price">₹${Number(box.price).toFixed(2)}</p>
        <button class="box-add-btn" data-box='${JSON.stringify(box).replace(/'/g, "&#39;")}'>ADD</button>
      </div>
    </div>
  `;
    }).join('');

    target.querySelectorAll('.box-add-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        const boxData = normalizeBoxForPopup(JSON.parse(btn.dataset.box.replace(/&#39;/g, "'")));
        const bagelOptions = getBoxOptionItems(boxData, 'bagel', availableBagels);
        const schmearOptions = getBoxOptionItems(boxData, 'schmear', availableSchmears);
        openBoxPopup(boxData, bagelOptions, schmearOptions);
      });
    });
  };

  renderBoxCards(boxContainer, regularBoxes);
  if (bagelBitesContainer) {
    renderBoxCards(bagelBitesContainer, bagelBitesBoxes);
  }

  boxSection.style.display = regularBoxes.length > 0 ? 'block' : 'none';
  if (bagelBitesSection) {
    bagelBitesSection.style.display = bagelBitesBoxes.length > 0 ? 'block' : 'none';
  }

  initBoxPopup();
}

// Helper to render menu items to the DOM
function renderMenuItems(items, MenuItemClass, grid) {
  const selectedPincode = getSelectedPincode();
  grid.querySelectorAll('.menu-item').forEach(el => el.remove());

  const categoryMap = {
    'bagels': 'bagelMenu',
    'schmears': 'schmearMenu',
    'desserts': 'dessertMenu',
    'carbies': 'carbiesSchmearMenu',
    'christmas_box': 'christmasBoxMenu'
  };

  items
    .filter(data => data.isAvailable !== false && (!selectedPincode || isItemAvailableForPincode(data, selectedPincode)))
    .forEach(data => {
      let html;
      if (MenuItemClass && MenuItemClass.fromData) {
        const mi = MenuItemClass.fromData({
          ...data,
          imageUrl: versionLocalAssetUrl(data.imageUrl || data.image || '')
        });
        html = mi.renderHTML();
      } else {
        html = `
          <div class="menu-item" data-id="${data.id}" data-name="${data.name}" data-price="${data.price}" data-category="${escapeHtml(data.category || '')}">
            ${data.imageUrl ? `<img src="${versionLocalAssetUrl(data.imageUrl)}" alt="${data.name}" loading="lazy">` : ''}
            <div class="menu-item-info">
              <h3>${data.name}</h3>
              <p class="price">₹${Number(data.price).toFixed(2)}</p>
              <div class="item-controls">
                <button class="qty-btn minus" data-id="${data.id}">−</button>
                <span class="qty" data-id="${data.id}">0</span>
                <button class="qty-btn plus" data-id="${data.id}">+</button>
              </div>
            </div>
          </div>
        `;
      }

      const cat = (data.category || '').trim().toLowerCase();
      const targetId = categoryMap[cat];
      if (targetId) {
        const target = document.getElementById(targetId);
        if (target) target.insertAdjacentHTML('beforeend', html);
        else grid.insertAdjacentHTML('beforeend', html);
      } else {
        grid.insertAdjacentHTML('beforeend', html);
      }
    });

  // Restore cart quantities
  try {
    const raw = localStorage.getItem('rr_cart');
    if (raw) {
      const cart = JSON.parse(raw);
      (cart.items || []).forEach(it => {
        const qEl = document.querySelector(`.qty[data-id="${it.id}"]`);
        if (qEl) qEl.textContent = it.qty;
      });
    }
  } catch (e) { }
}

function ensurePincodeGate() {
  let gate = document.getElementById('pincodeGate');
  if (gate) return gate;

  gate = document.createElement('div');
  gate.id = 'pincodeGate';
  gate.className = 'pincode-gate-overlay active';
  gate.innerHTML = `
    <div class="pincode-gate-card">
      <div id="pincodeEntryState">
        <h3>Enter your pincode</h3>
        <p>Choose the delivery pincode to see what’s available in your area.</p>
        <div class="pincode-gate-form">
          <input id="menuPincodeInput" type="text" inputmode="numeric" maxlength="6" placeholder="e.g. 400001" />
          <button id="menuPincodeSubmit" type="button">
            <span class="pincode-submit-label">Continue</span>
            <span class="pincode-submit-spinner" aria-hidden="true"></span>
          </button>
        </div>
        <div id="menuPincodeError" class="pincode-gate-error"></div>
      </div>

      <div id="pincodeUnavailableState" style="display:none;">
        <h3>Sorry</h3>
        <p>We don’t deliver to your location yet, but we’re working hard on it.</p>
        <button id="pincodeContinueAnyway" class="pincode-warning-button" type="button">Continue to menu</button>
      </div>
    </div>
  `;

  document.body.appendChild(gate);

  const input = gate.querySelector('#menuPincodeInput');
  const submit = gate.querySelector('#menuPincodeSubmit');
  const submitLabel = gate.querySelector('.pincode-submit-label');
  const error = gate.querySelector('#menuPincodeError');
  const entryState = gate.querySelector('#pincodeEntryState');
  const unavailableState = gate.querySelector('#pincodeUnavailableState');
  const continueAnyway = gate.querySelector('#pincodeContinueAnyway');

  const showUnavailableState = () => {
    entryState.style.display = 'none';
    unavailableState.style.display = 'block';
  };

  const showEntryState = () => {
    entryState.style.display = 'block';
    unavailableState.style.display = 'none';
    error.classList.remove('visible');
  };

  const setSubmitState = (isLoading) => {
    submit.disabled = isLoading;
    submit.classList.toggle('is-loading', isLoading);
    if (submitLabel) {
      submitLabel.textContent = isLoading ? 'Checking…' : 'Continue';
    }
  };

  submit.addEventListener('click', async () => {
    const value = input.value.trim();
    if (!value) {
      error.textContent = 'Please enter a pincode.';
      error.classList.add('visible');
      return;
    }

    setSubmitState(true);

    try {
      const response = await fetch('/.netlify/functions/pincodes', { cache: 'no-store' });
      if (!response.ok) throw new Error('Unable to validate pincode');
      const pincodes = await response.json();
      const validCodes = (pincodes || []).map(p => String(p.code));
      if (!validCodes.includes(value)) {
        showUnavailableState();
        continueAnyway.dataset.pincode = value;
        return;
      }

      localStorage.setItem(MENU_PINCODE_KEY, value);
      error.classList.remove('visible');
      gate.classList.remove('active');
      updatePincodeControl();
      renderMenu();
    } catch (e) {
      console.error('Pincode validation failed', e);
      error.textContent = 'Unable to validate pincode right now. Please try again.';
      error.classList.add('visible');
    } finally {
      setSubmitState(false);
    }
  });

  continueAnyway.addEventListener('click', () => {
    const value = (continueAnyway.dataset.pincode || input.value.trim());
    if (value) {
      localStorage.setItem(MENU_PINCODE_KEY, value);
    }
    gate.classList.remove('active');
    updatePincodeControl();
    renderMenu();
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      submit.click();
    }
  });

  showEntryState();
  return gate;
}

function showMenuSkeleton(loader) {
  if (!loader) return;
  const grid = document.querySelector('.menu-grid');
  if (grid) {
    grid.style.display = 'none';
  }
  loader.classList.remove('error');
  loader.classList.add('is-loading-skeleton');
  loader.style.display = '';
  loader.innerHTML = `
    <div class="skeleton-menu-group">
      <div class="small-menu-title skeleton-section-header">
        <h3>BAGELS</h3>
        <div class="section-line"></div>
      </div>
      <div class="skeleton-grid">
        <div class="skeleton-card">
          <div class="skeleton-image"></div>
          <div class="skeleton-line short"></div>
          <div class="skeleton-line"></div>
          <div class="skeleton-line tiny"></div>
        </div>
        <div class="skeleton-card">
          <div class="skeleton-image"></div>
          <div class="skeleton-line short"></div>
          <div class="skeleton-line"></div>
          <div class="skeleton-line tiny"></div>
        </div>
        <div class="skeleton-card">
          <div class="skeleton-image"></div>
          <div class="skeleton-line short"></div>
          <div class="skeleton-line"></div>
          <div class="skeleton-line tiny"></div>
        </div>
        <div class="skeleton-card">
          <div class="skeleton-image"></div>
          <div class="skeleton-line short"></div>
          <div class="skeleton-line"></div>
          <div class="skeleton-line tiny"></div>
        </div>
      </div>
    </div>

    <div class="skeleton-menu-group">
      <div class="small-menu-title skeleton-section-header">
        <h3>SCHMEARS</h3>
        <div class="section-line"></div>
      </div>
      <div class="skeleton-grid">
        <div class="skeleton-card">
          <div class="skeleton-image"></div>
          <div class="skeleton-line short"></div>
          <div class="skeleton-line"></div>
          <div class="skeleton-line tiny"></div>
        </div>
        <div class="skeleton-card">
          <div class="skeleton-image"></div>
          <div class="skeleton-line short"></div>
          <div class="skeleton-line"></div>
          <div class="skeleton-line tiny"></div>
        </div>
        <div class="skeleton-card">
          <div class="skeleton-image"></div>
          <div class="skeleton-line short"></div>
          <div class="skeleton-line"></div>
          <div class="skeleton-line tiny"></div>
        </div>
      </div>
    </div>

    <div class="skeleton-menu-group">
      <div class="small-menu-title skeleton-section-header">
        <h3>DESSERTS</h3>
        <div class="section-line"></div>
      </div>
      <div class="skeleton-grid">
        <div class="skeleton-card">
          <div class="skeleton-image"></div>
          <div class="skeleton-line short"></div>
          <div class="skeleton-line"></div>
          <div class="skeleton-line tiny"></div>
        </div>
        <div class="skeleton-card">
          <div class="skeleton-image"></div>
          <div class="skeleton-line short"></div>
          <div class="skeleton-line"></div>
          <div class="skeleton-line tiny"></div>
        </div>
        <div class="skeleton-card">
          <div class="skeleton-image"></div>
          <div class="skeleton-line short"></div>
          <div class="skeleton-line"></div>
          <div class="skeleton-line tiny"></div>
        </div>
      </div>
    </div>
  `;
}

async function renderMenu() {
  const grid = document.querySelector('.menu-grid');
  const loader = document.getElementById('menuLoader');
  const selectedPincode = getSelectedPincode();
  updatePincodeControl();

  if (!selectedPincode) {
    ensurePincodeGate();
    if (loader) loader.style.display = 'none';
    if (!grid) return;
    return;
  }

  if (!grid) return;

  let MenuItemClass = null;
  try {
    const mod = await import('./models/MenuItem.js?v=1792855803718');
    MenuItemClass = mod && (mod.default || mod.MenuItem);
  } catch (e) {
    console.warn('Dynamic import of MenuItem failed, falling back to inline renderer', e);
  }

  showMenuSkeleton(loader);

  try {
    const controller = new AbortController();
    const timeoutMs = 20000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let dataRes;
    try {
      const dataUrl = ASSET_VERSION
        ? `/.netlify/functions/menu-data?v=${encodeURIComponent(ASSET_VERSION)}`
        : '/.netlify/functions/menu-data';
      dataRes = await fetch(dataUrl, {
        cache: 'no-store',
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }

    if (!dataRes.ok) throw new Error(`HTTP ${dataRes.status}`);
    const allData = await dataRes.json();

    if (!Array.isArray(allData.menu) || !Array.isArray(allData.boxes) || !allData.combo || typeof allData.combo !== 'object') {
      throw new Error('Invalid menu data received');
    }

    currentMenuItems = allData.menu;
    currentComboSettings = allData.combo;
    const boxes = allData.boxes;
    window._rrMenuItems = currentMenuItems;
    availableBagels = currentMenuItems.filter(it => (it.category || '').toLowerCase() === 'bagels' && it.isAvailable !== false);
    availableSchmears = currentMenuItems.filter(it => (it.category || '').toLowerCase() === 'schmears' && it.isAvailable !== false);

    renderMenuItems(currentMenuItems, MenuItemClass, grid);

    if (!grid._rr_init) {
      grid.addEventListener('click', function (e) {
        const btn = e.target.closest('.qty-btn');
        if (!btn || btn.classList.contains('combo-plus') || btn.classList.contains('combo-minus')) return;
        const id = btn.dataset.id;
        const qtyEl = document.querySelector(`.qty[data-id="${id}"]`);
        if (!qtyEl) return;
        let qty = parseInt(qtyEl.textContent, 10) || 0;
        qty = btn.classList.contains('plus') ? qty + 1 : Math.max(0, qty - 1);
        qtyEl.textContent = qty;
        if (typeof updateCart === 'function') updateCart();
      });
      grid._rr_init = true;
    }

    if (loader) {
      loader.classList.remove('is-loading-skeleton');
      loader.innerHTML = '';
      loader.style.display = 'none';
    }

    const menuGrid = document.querySelector('.menu-grid');
    if (menuGrid) {
      menuGrid.style.display = '';
    }

    await renderCombo(currentMenuItems, currentComboSettings);
    renderCarbiesSandwich(currentMenuItems, currentComboSettings);
    updateCarbiesSectionVisibility();

    const boxSection = document.getElementById('boxSection');
    const boxContainer = document.getElementById('boxContainer');
    if (boxSection && boxContainer && boxes.length > 0) {
      renderBoxesToDOM(boxes, boxSection, boxContainer);
    } else if (boxSection) {
      boxSection.style.display = 'none';
    }

    if (typeof updateCart === 'function') updateCart();
  } catch (err) {
    console.error('Failed to load menu', err);
    if (loader) {
      loader.classList.remove('is-loading-skeleton');
      loader.classList.add('error');
      const msg = (err && err.name === 'AbortError') ? 'Request timed out' : (err && err.message) || 'Failed to load';
      loader.innerHTML = `${msg}. <button id="menuRetry">Retry</button>`;
      const retryBtn = document.getElementById('menuRetry');
      if (retryBtn) retryBtn.addEventListener('click', () => renderMenu());
    }
  }

  // Apply section visibility based on order type
  applyOrderTypeVisibility();
}

// Show/hide sections based on order type (popup mode = combos + desserts only)
function applyOrderTypeVisibility() {
  const isPopupMode = window._rrOrderType === 'popup';

  // Sections to hide in popup mode
  const bagelMenu = document.getElementById('bagelMenu');
  const schmearMenu = document.getElementById('schmearMenu');
  const dessertMenu = document.getElementById('dessertMenu');
  const boxSection = document.getElementById('boxSection');
  const christmasBoxSection = document.getElementById('christmasBoxSection');
  const christmasBoxMenu = document.getElementById('christmasBoxMenu');
  const hasChristmasBox = !!christmasBoxMenu?.querySelector('.menu-item');

  if (christmasBoxSection) {
    christmasBoxSection.style.display = !isPopupMode && hasChristmasBox ? '' : 'none';
  }

  // Find the small-menu-title parents for hiding the titles too
  const smallTitles = document.querySelectorAll('.small-menu-title');

  if (isPopupMode) {
    // Hide individual menu categories (except desserts)
    if (bagelMenu) bagelMenu.style.display = 'none';
    if (schmearMenu) schmearMenu.style.display = 'none';
    if (boxSection) boxSection.style.display = 'none';
    // Keep desserts visible
    if (dessertMenu) dessertMenu.style.display = '';

    // Hide titles for bagels, schmears only
    smallTitles.forEach(title => {
      const h3Text = title.querySelector('h3')?.textContent?.toLowerCase() || '';
      if (h3Text.includes('bagel') && !h3Text.includes('combo') && !h3Text.includes('box')) {
        title.style.display = 'none';
      } else if (h3Text.includes('schmear') && !h3Text.includes('combo')) {
        title.style.display = 'none';
      }
      // Keep desserts title visible
    });
  } else {
    // Show all sections (home delivery mode)
    if (bagelMenu) bagelMenu.style.display = '';
    if (schmearMenu) schmearMenu.style.display = '';
    if (dessertMenu) dessertMenu.style.display = '';
    // The combined menu response controls box section visibility.

    smallTitles.forEach(title => {
      title.style.display = '';
    });
  }
}

// Listen for order type selection to re-render
window.addEventListener('orderTypeSelected', async function (e) {
  if (currentMenuItems && currentComboSettings) {
    await renderCombo(currentMenuItems, currentComboSettings);
    renderCarbiesSandwich(currentMenuItems, currentComboSettings);
    updateCarbiesSectionVisibility();
  }

  applyOrderTypeVisibility();
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', renderMenu);
} else {
  renderMenu();
}