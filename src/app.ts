import kofiLogo from './assets/kofi_logo.webp';
import stackedLogo from './assets/brutebookmarks-stacked-logo.svg?raw';
import { lucidePickerMarkup } from './components/lucide-picker';

export function renderApp(): void {
  const app = document.querySelector<HTMLDivElement>('#app')!;
  app.innerHTML = `
    <!-- Welcome Gate -->
    <div id="welcome-gate" class="welcome-gate" role="dialog" aria-modal="true" aria-label="Welcome to Brute Bookmarks" aria-describedby="welcome-gate-subtitle">
      <div class="welcome-gate-content">
        <div class="welcome-gate-logo" role="img" aria-label="Brute Bookmarks">${stackedLogo}</div>
        <div id="welcome-wall" class="welcome-wall" aria-hidden="true"></div>
        <p id="welcome-gate-subtitle" class="welcome-gate-subtitle">Your bookmarks, at a glance.</p>
        <div class="welcome-gate-options">
          <button id="gate-local-btn" class="welcome-gate-btn gate-btn-local">
            <span class="gate-btn-label">Use locally</span>
            <span class="gate-btn-desc">No account. Stored in this browser. Free forever.</span>
          </button>
          <button id="gate-sync-btn" class="welcome-gate-btn gate-btn-sync">
            <span class="gate-btn-label">Sign up / Sign in <span id="gate-founding-count" class="gate-founding-count"></span></span>
            <span class="gate-btn-desc">Sync across devices. Free for the first 1,000 members.</span>
          </button>
        </div>
        <p class="welcome-gate-links"><a href="/features">Features</a><a href="/privacy">Privacy</a></p>
      </div>
    </div>

    <div class="container">
      <header class="brute-header">
        <div class="header-title-box">
          <h1><span id="brand-brute">Br<span id="brand-u">u</span>te</span><em id="brand-bookmarks">Bookma<span id="brand-r">r</span>k<span class="brand-final-s">s</span></em></h1>
        </div>
        <div class="header-controls">
          <div class="clerk-slot">
            <button class="clerk-slot-btn" id="wireframe-btn" title="Toggle Wireframe" aria-label="Toggle Wireframe"><svg viewBox="0 0 512 512" fill="none" stroke="currentColor" stroke-width="20" stroke-miterlimit="10"><rect x="73.97" y="189.88" width="253" height="253"/><rect x="180.93" y="79.77" width="253" height="253"/><line x1="71.55" y1="186.5" x2="178.18" y2="77.21"/><line x1="326.97" y1="187.88" x2="433.93" y2="79.77"/><line x1="329.5" y1="445.82" x2="436.58" y2="335.19"/><line x1="73.97" y1="440.88" x2="185.9" y2="329.41"/></svg></button>
            <button class="clerk-slot-btn" id="barscale-btn" title="Cycle Bar Scale" aria-label="Cycle Bar Scale"><svg viewBox="0 0 512 512" fill="none" stroke="currentColor" stroke-width="20" stroke-miterlimit="10"><rect fill="currentColor" stroke="none" x="376.06" y="70.8" width="67.94" height="67.94"/><rect x="73.17" y="168.41" width="274.22" height="274.22"/><line x1="73.17" y1="443.46" x2="416.23" y2="98.07"/></svg></button>
            <button class="clerk-slot-btn" id="theme-toggle-btn" title="Toggle Theme" aria-label="Toggle Theme">☀</button>
          </div>
          <div class="size-controller" id="size-controller">
            <div class="size-handle" id="size-handle"></div>
          </div>
          <div class="action-buttons">
            <div id="clerk-user-button" class="clerk-user-button"><div class="clerk-user-button-mount"></div><svg class="default-avatar-overlay" viewBox="0 0 512 512" aria-hidden="true"><rect class="avatar-bg" width="512" height="512"/><rect class="avatar-shape" x="189.69" y="97.61" width="132.63" height="113.62"/><rect class="avatar-shape" x="110.55" y="225.59" width="290.89" height="188.81"/></svg></div>
            <button class="action-btn" id="settings-btn" title="Settings" aria-label="Settings">⚙</button>
            <button class="action-btn" id="add-category-btn" title="Add Category" aria-label="Add Category">+</button>
          </div>
        </div>
      </header>

      <div id="categories-container">
        <!-- Categories will be rendered here -->
      </div>

      <footer>
        <span class="footer-text"><a href="/features">Features</a> · <a href="/privacy">Privacy</a></span>
        <a href="https://ko-fi.com/hntbo" target="_blank" rel="noopener noreferrer" class="footer-contact">Buy me a <img src="${kofiLogo}" alt="Ko-fi" class="kofi-logo"></a>
        <a href="mailto:contact@brutebookmarks.com" class="footer-contact">contact@brutebookmarks.com</a>
        <span class="footer-text">Icons via <a href="https://commons.wikimedia.org" target="_blank" rel="noopener noreferrer">Wikimedia Commons</a> · Emoji by <a href="https://github.com/twitter/twemoji" target="_blank" rel="noopener noreferrer">Twemoji</a> (CC-BY 4.0)</span>
      </footer>
    </div>

    <!-- Mobile Toolbar -->
    <div class="mobile-toolbar">
      <button class="mobile-toolbar-btn" id="mobile-add-btn" title="Add Category" aria-label="Add Category">+</button>
      <button class="mobile-toolbar-btn" id="mobile-theme-btn" title="Toggle Theme" aria-label="Toggle Theme">☀</button>
      <div class="mobile-toolbar-btn" id="mobile-avatar-btn"><div class="clerk-user-button-mount"></div><svg class="default-avatar-overlay" viewBox="0 0 512 512" aria-hidden="true"><rect class="avatar-bg" width="512" height="512"/><rect class="avatar-shape" x="189.69" y="97.61" width="132.63" height="113.62"/><rect class="avatar-shape" x="110.55" y="225.59" width="290.89" height="188.81"/></svg></div>
      <button class="mobile-toolbar-btn" id="mobile-wireframe-btn" title="Toggle Wireframe" aria-label="Toggle Wireframe"><svg viewBox="0 0 512 512" fill="none" stroke="currentColor" stroke-width="20" stroke-miterlimit="10"><rect x="73.97" y="189.88" width="253" height="253"/><rect x="180.93" y="79.77" width="253" height="253"/><line x1="71.55" y1="186.5" x2="178.18" y2="77.21"/><line x1="326.97" y1="187.88" x2="433.93" y2="79.77"/><line x1="329.5" y1="445.82" x2="436.58" y2="335.19"/><line x1="73.97" y1="440.88" x2="185.9" y2="329.41"/></svg></button>
      <button class="mobile-toolbar-btn" id="mobile-settings-btn" title="Settings" aria-label="Settings">⚙</button>
    </div>

    <!-- Add/Edit Bookmark Modal -->
    <div id="bookmark-modal" class="modal" role="dialog" aria-modal="true" aria-labelledby="bookmark-modal-title">
      <div class="modal-content">
        <div class="modal-header">
          <h2 id="bookmark-modal-title">Add Bookmark</h2>
          <button class="modal-close" id="bookmark-modal-close" aria-label="Close">×</button>
        </div>
        <form id="bookmark-form">
          <div class="modal-body">
            <div class="form-group-inline">
              <label for="bookmark-title">Name</label>
              <input type="text" id="bookmark-title" required placeholder="Google, YouTube, GitHub...">
            </div>
            <div class="form-group-inline">
              <label for="bookmark-url">URL</label>
              <input type="url" id="bookmark-url" required placeholder="https://example.com">
            </div>
            <div class="form-group-inline">
              <label for="bookmark-category-select">Category</label>
              <select id="bookmark-category-select"></select>
            </div>

            <div class="icon-section">
              <h3>Current icon</h3>

              <div class="icon-preview" id="icon-preview">
                <img class="icon-preview-img" id="preview-icon" src="" alt="Icon preview">
                <div class="icon-preview-info">
                  <p id="icon-source">No icon selected</p>
                  <p id="favicon-status" role="status"></p>
                </div>
              </div>

              <div class="icon-options">
                <button type="button" class="btn btn-small" id="use-favicon-btn">Use Favicon</button>
                <button type="button" class="btn btn-small" id="search-wikimedia-btn">Search Wikimedia</button>
                <button type="button" class="btn btn-small" id="use-emoji-btn">Use Emoji</button>
                <button type="button" class="btn btn-small" id="use-lucide-btn" aria-controls="lucide-picker" aria-expanded="false">Lucide Icons</button>
                <button type="button" class="btn btn-small" id="upload-custom-btn">Upload Custom</button>
              </div>

              <!-- Icon Search -->
              ${lucidePickerMarkup}
              <div id="icon-search-container" class="hidden">
                <div class="icon-search-box">
                  <input type="text" id="icon-search-query" placeholder="Search for logo..." aria-label="Search Wikimedia for a logo">
                  <button type="button" class="btn btn-small btn-primary" id="icon-search-btn">Search</button>
                </div>
                <div id="icon-search-loading" class="loading hidden">
                  <div class="spinner"></div>
                  <p>Searching Wikimedia Commons...</p>
                </div>
                <div id="icon-results" class="icon-results"></div>
              </div>

              <!-- Emoji Search -->
              <div id="emoji-search-container" class="hidden">
                <div class="icon-search-box">
                  <input type="text" id="emoji-search-query" placeholder="Search emoji (home, work, star...)" aria-label="Search emoji">
                </div>
                <div id="emoji-results" class="icon-results"></div>
              </div>

              <input type="file" id="custom-icon-input" accept="image/*" style="display:none">
            </div>

            <input type="hidden" id="bookmark-category-id">
            <input type="hidden" id="bookmark-icon-path">
          </div>

          <div class="modal-actions">
            <button type="button" class="modal-btn delete hidden" id="delete-bookmark-btn">Delete</button>
            <div class="modal-actions-right">
              <button type="button" class="modal-btn cancel" id="bookmark-cancel-btn">Cancel</button>
              <button type="submit" class="modal-btn save">Save Bookmark</button>
            </div>
          </div>
        </form>
      </div>
    </div>

    <!-- Add/Edit Category Modal -->
    <div id="category-modal" class="modal" role="dialog" aria-modal="true" aria-labelledby="category-modal-title">
      <div class="modal-content">
        <div class="modal-header">
          <h2 id="category-modal-title">New Category</h2>
          <button class="modal-close" id="category-modal-close" aria-label="Close">×</button>
        </div>
        <form id="category-form">
          <div class="modal-body">
            <div class="form-group">
              <label for="category-name">Category Name</label>
              <input type="text" id="category-name" required placeholder="Work, Social, Tools...">
            </div>
            <div class="form-group hidden" id="category-group-section">
              <label for="category-group-select">Tab Group</label>
              <select id="category-group-select">
                <option value="">None (standalone)</option>
                <option value="__new__">+ Create new group...</option>
              </select>
            </div>
            <input type="hidden" id="editing-category-id">
          </div>
          <div class="modal-actions">
            <button type="button" class="modal-btn delete hidden" id="delete-category-btn">Delete</button>
            <div class="modal-actions-right">
              <button type="button" class="modal-btn cancel" id="category-cancel-btn">Cancel</button>
              <button type="submit" class="modal-btn save" id="category-save-btn">Create Category</button>
            </div>
          </div>
        </form>
      </div>
    </div>

    <!-- Settings Modal -->
    <div id="settings-modal" class="modal" role="dialog" aria-modal="true" aria-labelledby="settings-modal-title">
      <div class="modal-content">
        <div class="modal-header">
          <h2 id="settings-modal-title">Settings</h2>
          <button class="modal-close" id="settings-modal-close" aria-label="Close">×</button>
        </div>
        <div class="modal-body">
          <div class="settings-section" id="settings-account-section"></div>
          <div class="settings-section">
            <h3>Display</h3>
            <div class="settings-row">
              <label for="show-card-names">Show Card Names</label>
              <input type="checkbox" id="show-card-names" checked>
            </div>
            <div class="settings-row">
              <label for="show-name-on-hover">Show Name on Hover</label>
              <input type="checkbox" id="show-name-on-hover" checked>
            </div>
            <div class="settings-row">
              <label for="autofill-url">Autofill URL from Clipboard</label>
              <input type="checkbox" id="autofill-url">
            </div>
            <div class="settings-row">
              <label for="open-bookmarks-in-new-tab">Open Bookmarks in New Tab</label>
              <input type="checkbox" id="open-bookmarks-in-new-tab" checked>
            </div>
            <div class="settings-row hidden" id="brute-profile-picture-row">
              <label for="use-brute-picture-profile">Use brute picture profile</label>
              <input type="checkbox" id="use-brute-picture-profile">
            </div>
            <div class="settings-row mobile-only">
              <label for="easter-eggs">Easter Eggs</label>
              <input type="checkbox" id="easter-eggs" checked>
            </div>
            <div class="settings-row mobile-only" id="column-picker-row">
              <label id="column-picker-label">Columns</label>
              <div class="column-picker" role="group" aria-labelledby="column-picker-label">
                <button class="column-picker-btn" data-columns="3" aria-pressed="false">3</button>
                <button class="column-picker-btn" data-columns="4" aria-pressed="false">4</button>
                <button class="column-picker-btn active" data-columns="5" aria-pressed="true">5</button>
              </div>
            </div>
            <div class="settings-row">
              <label for="accent-color-picker">Accent Color</label>
              <div class="accent-color-row">
                <input type="color" id="accent-color-picker" class="accent-color-input">
                <button class="btn btn-small" id="reset-accent-btn">Reset</button>
              </div>
            </div>
          </div>
          <div class="settings-section">
            <h3>Info</h3>
            <div class="settings-row settings-row-actions">
              <button class="btn" id="help-btn">Feature Overview</button>
              <a href="https://chromewebstore.google.com/search/brutebookmarks" target="_blank" rel="noopener noreferrer" class="btn">Install Chrome Extensions</a>
              <a href="https://www.brutebookmarks.com/privacy" target="_blank" rel="noopener noreferrer" class="btn">Privacy Policy</a>
            </div>
          </div>
          <div class="settings-section settings-section-bookmarks">
            <h3>Bookmarks</h3>
            <div class="settings-row">
              <button class="btn" id="smart-name-btn">Smart Name</button>
              <button class="btn" id="fetch-favicons-btn">Fetch Favicons</button>
              <button class="btn" id="import-data-btn">Import</button>
              <button class="btn" id="export-data-btn">Export</button>
              <button class="btn btn-danger" id="erase-data-btn">Erase</button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Help Modal -->
    <div id="help-modal" class="modal" role="dialog" aria-modal="true" aria-labelledby="help-modal-title">
      <div class="modal-content">
        <div class="modal-header">
          <h2 id="help-modal-title">Feature Overview</h2>
          <button class="modal-close" id="help-modal-close" aria-label="Close">×</button>
        </div>
        <div class="modal-body help-body"></div>
      </div>
    </div>

    <!-- Confirm/Alert Modal (replaces native browser dialogs) -->
    <div id="confirm-modal" class="modal" role="dialog" aria-modal="true" aria-labelledby="confirm-modal-title">
      <div class="modal-content">
        <div class="modal-header">
          <h2 id="confirm-modal-title">Confirm</h2>
          <button class="modal-close" id="confirm-modal-close" aria-label="Close">×</button>
        </div>
        <div class="modal-body">
          <p id="confirm-modal-message"></p>
          <div class="form-group hidden confirm-input-group" id="confirm-modal-input-group">
            <input type="text" id="confirm-modal-input" aria-labelledby="confirm-modal-message">
          </div>
        </div>
        <div class="modal-actions">
          <div class="modal-actions-right">
            <button class="modal-btn cancel" id="confirm-modal-cancel">Cancel</button>
            <button class="modal-btn save" id="confirm-modal-ok">OK</button>
          </div>
        </div>
      </div>
    </div>
  `;
}
