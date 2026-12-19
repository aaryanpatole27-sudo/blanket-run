
import './style.css'

import {
  authConfigured,
  completeAuthCallback,
  signIn,
  signOut,
  getAuthState,
  getAccessToken
} from './auth.js'

// Local backend URL. We will configure the production URL before deployment.
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:3001'

// Database records are loaded from the backend.
let inventory = []
let requests = []

let authState = {
  configured: authConfigured,
  isAuthenticated: false,
  roles: [],
  userId: null,
  email: null
}

function hasRole(...roles) {
  return authState.isAuthenticated &&
    roles.some(role => authState.roles.includes(role))
}

const app = document.querySelector('#app')

let activeFilter = 'All'
let searchText = ''
let dataLoading = true

const escapeHTML = value =>
  String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char])

// Common function for communicating with our backend.
async function apiRequest(path, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();

  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...options.headers
  };

  // All POST routes require a verified Cognito access token.
  if (method === 'POST') {
    const accessToken = await getAccessToken();

    if (!accessToken) {
      throw new Error(
        authConfigured
          ? 'Please sign in with an authorized account to continue.'
          : 'Authentication setup is pending. Cognito has not been configured yet.'
      );
    }

    headers.Authorization = `Bearer ${accessToken}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    method,
    headers
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || `Request failed (${response.status})`);
  }

  return data;
}


// Download inventory and shelter requests from DynamoDB.
async function loadData() {
  const [inventoryData, requestsData] = await Promise.all([
    apiRequest('/inventory'),
    apiRequest('/requests')
  ])

  if (!Array.isArray(inventoryData.items)) {
    throw new Error('Invalid inventory response from server.')
  }

  if (!Array.isArray(requestsData.requests)) {
    throw new Error('Invalid shelter requests response from server.')
  }

  inventory = inventoryData.items
  requests = requestsData.requests
  dataLoading = false

  render()
}

function showToast(message) {
  const toast = document.querySelector('#toast')

  if (!toast) return

  toast.textContent = message
  toast.classList.add('visible')

  clearTimeout(window.toastTimer)

  window.toastTimer = setTimeout(() => {
    toast.classList.remove('visible')
  }, 2800)
}

function renderInventory() {
  const filtered = inventory.filter(item => {
    const matchesFilter =
      activeFilter === 'All' || item.category === activeFilter

    const matchesSearch =
      `${item.name} ${item.location}`
        .toLowerCase()
        .includes(searchText.toLowerCase())

    return matchesFilter && matchesSearch
  })

  document.querySelector('#stock-count').textContent = dataLoading
    ? 'Loading donations...'
    : `${filtered.length} collection records`

  document.querySelector('#stock-grid').innerHTML = dataLoading
    ? '<p class="empty-state">Loading donations...</p>'
    : filtered.length
      ? filtered.map(item => `
        <article class="stock-card">
          <div class="stock-icon">
            ${item.category === 'Blankets' ? '🧣' : '🧥'}
          </div>

          <span class="status-pill available">
            Available
          </span>

          <h3>${escapeHTML(item.name)}</h3>

          <p class="muted">
            📍 ${escapeHTML(item.location)}
          </p>

          <div class="stock-bottom">
            <strong>
              ${Number(item.quantity)} <span>pieces</span>
            </strong>
            <small>${escapeHTML(item.date || '')}</small>
          </div>
        </article>
      `).join('')
      : '<p class="empty-state">No matching donations found.</p>'
}


function renderRequests() {
  document.querySelector('#request-grid').innerHTML = dataLoading
    ? '<p class="empty-state">Loading shelter requests...</p>'
    : requests.length
      ? requests.map(request => {
          const status = String(request.status || 'Open');
          const statusClass = escapeHTML(status.toLowerCase());
          const id = Number(request.id);

          const canClaim =
            status === 'Open' && hasRole('Volunteer', 'Admin');

          const isOwner =
            request.claimedBy === authState.userId;

          const canDeliver =
            status === 'Assigned' &&
            (hasRole('Admin') ||
              (hasRole('Volunteer') && isOwner));

          let actionMarkup = '';

          if (canClaim) {
            actionMarkup = `
              <button class="small-button" data-claim="${id}">
                Claim delivery →
              </button>
            `;
          } else if (canDeliver) {
            actionMarkup = `
              <button class="small-button delivered-button" data-deliver="${id}">
                Mark delivered
              </button>
            `;
          } else if (status === 'Open') {
            actionMarkup = `
              <span class="request-action-note">Open for volunteers</span>
            `;
          } else if (status === 'Assigned') {
            actionMarkup = `
              <span class="request-action-note">Delivery in progress</span>
            `;
          } else {
            actionMarkup = `
              <span class="delivered-label">✓ Delivered</span>
            `;
          }

          return `
            <article class="request-card">
              <div class="request-top">
                <span class="category-label">
                  ${escapeHTML(request.category)}
                </span>

                <span class="status-pill ${statusClass}">
                  ${escapeHTML(status)}
                </span>
              </div>

              <h3>${escapeHTML(request.shelter)}</h3>

              <p class="muted">
                📍 ${escapeHTML(request.location)}
              </p>

              <div class="request-bottom">
                <strong>
                  ${Number(request.quantity)}
                  <span>pieces needed</span>
                </strong>

                ${actionMarkup}
              </div>
            </article>
          `;
        }).join('')
      : '<p class="empty-state">No shelter requests yet.</p>';
}

function updateStats() {
  const total = inventory.reduce(
    (sum, item) => sum + Number(item.quantity || 0),
    0
  )

  document.querySelector('#total-stock').textContent = total

  document.querySelector('#open-requests').textContent =
    requests.filter(request => request.status === 'Open').length

  document.querySelector('#completed').textContent =
    requests.filter(request => request.status === 'Delivered').length
}

function render() {
  app.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <a class="brand" href="#">
          <span class="brand-mark">B</span>
          <span>blanket<span class="brand-light">run</span></span>
        </a>

        <nav>
          <a href="#overview">Overview</a>
          <a href="#inventory">Donations</a>
          <a href="#requests">Shelter requests</a>
        </nav>

        
<div class="header-actions">
  ${hasRole('Donor', 'Admin') ? `
    <button class="primary-button" id="add-donation">
      + Add donation
    </button>
  ` : ''}

  ${authConfigured
    ? authState.isAuthenticated
      ? `
        <div class="auth-profile">
          <div class="auth-meta">
            <span class="auth-email">
              ${escapeHTML(authState.email || 'Signed in')}
            </span>
            <span class="auth-roles">
              ${authState.roles.length
                ? authState.roles.map(escapeHTML).join(', ')
                : 'Awaiting role assignment'}
            </span>
          </div>
          <button class="outline-button" id="auth-sign-out">
            Sign out
          </button>
        </div>
      `
      : `
        <button class="outline-button auth-button" id="auth-sign-in">
          Sign in / Register
        </button>
      `
    : `
      <span class="auth-setup-note">
        Sign-in setup pending
      </span>
    `
  }
</div>

      </header>

      <main>
        <section class="hero" id="overview">
          <div class="hero-copy">
            <span class="eyebrow">WINTER RELIEF • PUNE, INDIA</span>

            <h1>Warmth should<br>reach <em>everyone.</em></h1>

            <p>
              Connecting generous donors, community shelters and volunteers
              to get winter essentials where they're needed most.
            </p>

            <div class="hero-actions">
              <a class="hero-button" href="#requests">
                Help deliver warmth ↗
              </a>

              <a class="text-link" href="#inventory">
                Explore donations ↓
              </a>
            </div>
          </div>

          <div class="hero-art">
            <div class="sun"></div>

            <div class="art-card">
              <span>✦</span>
              <strong>Small acts.<br>Warmer lives.</strong>
              <small>COMMUNITY IN ACTION</small>
            </div>

            <div class="art-note">
              Made for people<br>who care. ♡
            </div>
          </div>

          <div class="hero-foot">
            A LITTLE WARMTH GOES A LONG WAY <span>✳</span>
          </div>
        </section>

        <section class="stats" aria-label="Community impact">
          <div>
            <span>DONATIONS AVAILABLE</span>
            <strong id="total-stock">0</strong>
            <small>essential items</small>
          </div>

          <div>
            <span>OPEN SHELTER REQUESTS</span>
            <strong id="open-requests">0</strong>
            <small>waiting for help</small>
          </div>

          <div>
            <span>DELIVERIES COMPLETED</span>
            <strong id="completed">0</strong>
            <small>requests fulfilled</small>
          </div>
        </section>

        <section class="section-block" id="inventory">
          <div class="section-heading">
            <div>
              <span class="eyebrow">01 / THE DONATION POOL</span>
              <h2>Ready to share.</h2>
              <p>Every blanket and jacket can make a difference.</p>
            </div>

           ${hasRole('Donor', 'Admin') ? `
            <button class="outline-button" id="add-donation-2">
                  + Record donation
            </button>
                  ` : ''}
          </div>

          <div class="filters">
            <div class="filter-buttons">
              ${['All', 'Blankets', 'Jackets'].map(filter => `
                <button
                  class="filter-button ${activeFilter === filter ? 'selected' : ''}"
                  data-filter="${filter}"
                >
                  ${filter}
                </button>
              `).join('')}
            </div>

            <input
              id="stock-search"
              type="search"
              placeholder="Search donations or locations..."
              value="${escapeHTML(searchText)}"
            >
          </div>

          <div class="stock-grid" id="stock-grid"></div>
          <div class="record-count" id="stock-count"></div>
        </section>

        <section class="section-block requests-section" id="requests">
          <div class="section-heading">
            <div>
              <span class="eyebrow">02 / WHERE HELP IS NEEDED</span>
              <h2>Requests from the community.</h2>
              <p>Claim a delivery and help get essentials to a shelter.</p>
            </div>

            ${hasRole('ShelterStaff', 'Admin') ? `
  <button class="outline-button" id="new-request">
    + New shelter request
  </button>
` : ''}
          </div>

          <div class="request-grid" id="request-grid"></div>
        </section>

        <section class="bottom-cta">
          <div>
            <span class="eyebrow">WARMTH IS A TEAM EFFORT</span>
            <h2>One community.<br>Many warmer nights.</h2>
          </div>

          <p>
            Give what you can. Deliver what matters.<br>
            Make this winter a little kinder.
          </p>
        </section>
      </main>

      <footer>
        <a class="brand" href="#">
          <span class="brand-mark">B</span>
          blanket<span class="brand-light">run</span>
        </a>

        <span>Built with care for our communities. © 2026 Blanket Run</span>
      </footer>
    </div>

    <dialog id="entry-modal" class="entry-modal"></dialog>
    <div id="toast" class="toast" role="status"></div>
  `

  renderInventory()
  renderRequests()
  updateStats()

  document.querySelectorAll('[data-filter]').forEach(button => {
    button.addEventListener('click', () => {
      activeFilter = button.dataset.filter
      render()
    })
  })

  document.querySelector('#stock-search').addEventListener('input', event => {
    searchText = event.target.value
    renderInventory()
  })

  document.querySelectorAll('#add-donation, #add-donation-2').forEach(button => {
    button.addEventListener('click', () => openForm('donation'))
  })

  document.querySelector('#new-request')?.addEventListener('click', () => {
  openForm('request')
})

document.querySelector('#auth-sign-in')?.addEventListener('click', async () => {
  try {
    await signIn()
  } catch (error) {
    showToast(error.message || 'Unable to start sign-in.')
  }
})

document.querySelector('#auth-sign-out')?.addEventListener('click', async () => {
  try {
    await signOut()
  } catch (error) {
    showToast(error.message || 'Unable to sign out.')
  }
})

  document.querySelectorAll('[data-claim]').forEach(button => {
    button.addEventListener('click', () => {
      claimRequest(Number(button.dataset.claim), button)
    })
  })

  document.querySelectorAll('[data-deliver]').forEach(button => {
    button.addEventListener('click', () => {
      markDelivered(Number(button.dataset.deliver), button)
    })
  })
}

// Claim a request using the backend's atomic DynamoDB transaction.
async function claimRequest(id, button) {
  const originalText = button.textContent

  button.disabled = true
  button.textContent = 'Claiming...'

  try {
    await apiRequest(`/requests/${encodeURIComponent(id)}/claim`, {
      method: 'POST'
    })

    await loadData()

    showToast('Delivery claimed! The requested stock has been reserved.')

  } catch (error) {
    button.disabled = false
    button.textContent = originalText
    showToast(error.message || 'Unable to claim this delivery.')
  }
}

// Mark an assigned request as delivered in the database.
async function markDelivered(id, button) {
  const originalText = button.textContent

  button.disabled = true
  button.textContent = 'Updating...'

  try {
    await apiRequest(`/requests/${encodeURIComponent(id)}/delivered`, {
      method: 'POST'
    })

    await loadData()

    showToast('Delivery marked as completed. Thank you!')

  } catch (error) {
    button.disabled = false
    button.textContent = originalText
    showToast(error.message || 'Unable to update delivery status.')
  }
}

function openForm(type) {
  const dialog = document.querySelector('#entry-modal')
  const isDonation = type === 'donation'

  const successMessage = isDonation
    ? 'Donation added to the collection pool!'
    : 'Shelter request added successfully!'

  dialog.innerHTML = `
    <form id="entry-form" class="modal-form">
      <button
        type="button"
        class="modal-close"
        id="close-modal"
        aria-label="Close"
      >×</button>

      <span class="eyebrow">
        ${isDonation ? 'GROW THE DONATION POOL' : 'HELP A SHELTER'}
      </span>

      <h2>
        ${isDonation ? 'Record a donation' : 'Create a shelter request'}
      </h2>

      <label>
        ${isDonation ? 'Donation centre / source' : 'Shelter name'}

        <input
          name="name"
          required
          maxlength="100"
          placeholder="${isDonation ? 'e.g. Pune Community Centre' : 'e.g. Hope Shelter'}"
        >
      </label>

      <label>
        Item type
        <select name="category">
          <option>Blankets</option>
          <option>Jackets</option>
        </select>
      </label>

      <label>
        Number of pieces
        <input
          name="quantity"
          type="number"
          min="1"
          max="500"
          step="1"
          required
          placeholder="e.g. 10"
        >
      </label>

      <label>
        Location
        <input
          name="location"
          required
          maxlength="100"
          placeholder="e.g. Pune"
        >
      </label>

      <button
        class="primary-button submit-button"
        type="submit"
      >
        ${isDonation ? 'Save donation' : 'Submit request'}
      </button>
    </form>
  `

  dialog.showModal()

  document.querySelector('#close-modal').addEventListener('click', () => {
    dialog.close()
  })

  dialog.querySelector('#entry-form').addEventListener('submit', async event => {
    event.preventDefault()

    const form = new FormData(event.target)

    const name = String(form.get('name') || '').trim()
    const category = String(form.get('category') || '')
    const quantity = Number(form.get('quantity'))
    const location = String(form.get('location') || '').trim()

    if (
      !name ||
      !location ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 500
    ) {
      showToast('Please enter valid form details.')
      return
    }

    const submitButton = event.target.querySelector('[type="submit"]')
    const originalText = submitButton.textContent

    submitButton.disabled = true
    submitButton.textContent = 'Saving...'

    try {
      const payload = {
        category,
        quantity,
        location
      }

      if (isDonation) {
        payload.name = name

        await apiRequest('/inventory', {
          method: 'POST',
          body: JSON.stringify(payload)
        })
      } else {
        payload.shelter = name

        await apiRequest('/requests', {
          method: 'POST',
          body: JSON.stringify(payload)
        })
      }

      dialog.close()

      try {
        await loadData()
        showToast(successMessage)
      } catch (refreshError) {
        showToast('Saved successfully. Refresh the page to reload the data.')
      }

    } catch (error) {
      submitButton.disabled = false
      submitButton.textContent = originalText

      showToast(error.message || 'Unable to save your information.')
    }
  })
}

// Render the existing page immediately, then load real database records.
async function initializeApp() {
  let authError = null;

  try {
    await completeAuthCallback();
  } catch (error) {
    authError = error.message;
  }

  try {
    authState = await getAuthState();
  } catch (error) {
    authError = authError || error.message;
  }

  render();

  if (authError) {
    showToast(`Authentication error: ${authError}`);
  }

  loadData().catch(error => {
    dataLoading = false;
    render();

    showToast(
      `Unable to connect to Blanket Run API: ${error.message}`
    );
  });
}

initializeApp();
