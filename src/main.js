
import './style.css'

const inventory = [
  { id: 1, category: 'Blankets', name: 'Warm winter blankets', quantity: 42, location: 'Pune Central Collection', date: 'Today' },
  { id: 2, category: 'Jackets', name: 'Winter jackets', quantity: 28, location: 'Aundh Donation Centre', date: 'Today' },
  { id: 3, category: 'Blankets', name: 'Thermal blankets', quantity: 16, location: 'Shivajinagar Collection', date: 'Yesterday' }
]

const requests = [
  { id: 101, shelter: 'Hope Community Shelter', category: 'Blankets', quantity: 12, location: 'Pune', status: 'Open' },
  { id: 102, shelter: 'Sunrise Care Home', category: 'Jackets', quantity: 8, location: 'Aundh', status: 'Open' },
  { id: 103, shelter: 'Helping Hands Centre', category: 'Blankets', quantity: 6, location: 'Shivajinagar', status: 'Assigned' }
]

const app = document.querySelector('#app')
let activeFilter = 'All'
let searchText = ''

const escapeHTML = value =>
  String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;',
    '"': '&quot;', "'": '&#39;'
  })[char])

function showToast(message) {
  const toast = document.querySelector('#toast')
  toast.textContent = message
  toast.classList.add('visible')
  clearTimeout(window.toastTimer)
  window.toastTimer = setTimeout(() => toast.classList.remove('visible'), 2800)
}

function renderInventory() {
  const filtered = inventory.filter(item => {
    const matchesFilter = activeFilter === 'All' || item.category === activeFilter
    const matchesSearch = `${item.name} ${item.location}`.toLowerCase().includes(searchText.toLowerCase())
    return matchesFilter && matchesSearch
  })

  document.querySelector('#stock-count').textContent = `${filtered.length} collection records`

  document.querySelector('#stock-grid').innerHTML = filtered.length
    ? filtered.map(item => `
      <article class="stock-card">
        <div class="stock-icon">${item.category === 'Blankets' ? '🧣' : '🧥'}</div>
        <span class="status-pill available">Available</span>
        <h3>${escapeHTML(item.name)}</h3>
        <p class="muted">📍 ${escapeHTML(item.location)}</p>
        <div class="stock-bottom">
          <strong>${item.quantity} <span>pieces</span></strong>
          <small>${item.date}</small>
        </div>
      </article>
    `).join('')
    : '<p class="empty-state">No matching donations found.</p>'
}

function renderRequests() {
  document.querySelector('#request-grid').innerHTML = requests.map(request => `
    <article class="request-card">
      <div class="request-top">
        <span class="category-label">${escapeHTML(request.category)}</span>
        <span class="status-pill ${request.status.toLowerCase()}">${request.status}</span>
      </div>
      <h3>${escapeHTML(request.shelter)}</h3>
      <p class="muted">📍 ${escapeHTML(request.location)}</p>
      <div class="request-bottom">
        <strong>${request.quantity} <span>pieces needed</span></strong>
        ${request.status === 'Open'
          ? `<button class="small-button" data-claim="${request.id}">Claim delivery →</button>`
          : request.status === 'Assigned'
            ? `<button class="small-button delivered-button" data-deliver="${request.id}">Mark delivered</button>`
            : '<span class="delivered-label">✓ Delivered</span>'}
      </div>
    </article>
  `).join('')
}

function updateStats() {
  const total = inventory.reduce((sum, item) => sum + item.quantity, 0)
  document.querySelector('#total-stock').textContent = total
  document.querySelector('#open-requests').textContent = requests.filter(r => r.status === 'Open').length
  document.querySelector('#completed').textContent = requests.filter(r => r.status === 'Delivered').length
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
        <button class="primary-button" id="add-donation">+ Add donation</button>
      </header>

      <main>
        <section class="hero" id="overview">
          <div class="hero-copy">
            <span class="eyebrow">WINTER RELIEF • PUNE, INDIA</span>
            <h1>Warmth should<br>reach <em>everyone.</em></h1>
            <p>Connecting generous donors, community shelters and volunteers to get winter essentials where they're needed most.</p>
            <div class="hero-actions">
              <a class="hero-button" href="#requests">Help deliver warmth ↗</a>
              <a class="text-link" href="#inventory">Explore donations ↓</a>
            </div>
          </div>
          <div class="hero-art">
            <div class="sun"></div>
            <div class="art-card">
              <span>❄️</span>
              <strong>Small acts.<br>Warmer lives.</strong>
              <small>COMMUNITY IN ACTION</small>
            </div>
            <div class="art-note">Made for people<br>who care. ♡</div>
          </div>
          <div class="hero-foot">A LITTLE WARMTH GOES A LONG WAY <span>✳</span></div>
        </section>

        <section class="stats" aria-label="Community impact">
          <div><span>DONATIONS AVAILABLE</span><strong id="total-stock">0</strong><small>essential items</small></div>
          <div><span>OPEN SHELTER REQUESTS</span><strong id="open-requests">0</strong><small>waiting for help</small></div>
          <div><span>DELIVERIES COMPLETED</span><strong id="completed">0</strong><small>requests fulfilled</small></div>
        </section>

        <section class="section-block" id="inventory">
          <div class="section-heading">
            <div><span class="eyebrow">01 / THE DONATION POOL</span><h2>Ready to share.</h2><p>Every blanket and jacket can make a difference.</p></div>
            <button class="outline-button" id="add-donation-2">+ Record donation</button>
          </div>
          <div class="filters">
            <div class="filter-buttons">
              ${['All', 'Blankets', 'Jackets'].map(filter =>
                `<button class="filter-button ${activeFilter === filter ? 'selected' : ''}" data-filter="${filter}">${filter}</button>`
              ).join('')}
            </div>
            <input id="stock-search" type="search" placeholder="Search donations or locations..." value="${escapeHTML(searchText)}">
          </div>
          <div class="stock-grid" id="stock-grid"></div>
          <div class="record-count" id="stock-count"></div>
        </section>

        <section class="section-block requests-section" id="requests">
          <div class="section-heading">
            <div><span class="eyebrow">02 / WHERE HELP IS NEEDED</span><h2>Requests from the community.</h2><p>Claim a delivery and help get essentials to a shelter.</p></div>
            <button class="outline-button" id="new-request">+ New shelter request</button>
          </div>
          <div class="request-grid" id="request-grid"></div>
        </section>

        <section class="bottom-cta">
          <div><span class="eyebrow">WARMTH IS A TEAM EFFORT</span><h2>One community.<br>Many warmer nights.</h2></div>
          <p>Give what you can. Deliver what matters.<br>Make this winter a little kinder.</p>
        </section>
      </main>

      <footer><a class="brand" href="#"><span class="brand-mark">B</span> blanket<span class="brand-light">run</span></a><span>Built with care for our communities. © 2026 Blanket Run</span></footer>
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

  document.querySelectorAll('#add-donation, #add-donation-2').forEach(button =>
    button.addEventListener('click', () => openForm('donation'))
  )

  document.querySelector('#new-request').addEventListener('click', () => openForm('request'))

  document.querySelectorAll('[data-claim]').forEach(button => {
    button.addEventListener('click', () => claimRequest(Number(button.dataset.claim)))
  })

  document.querySelectorAll('[data-deliver]').forEach(button => {
    button.addEventListener('click', () => {
      const request = requests.find(r => r.id === Number(button.dataset.deliver))
      if (request) {
        request.status = 'Delivered'
        render()
        showToast('Delivery marked as completed. Thank you!')
      }
    })
  })
}

function claimRequest(id) {
  const request = requests.find(r => r.id === id)
  if (!request) return

  const matchingStock = inventory.filter(item => item.category === request.category)
  const available = matchingStock.reduce((sum, item) => sum + item.quantity, 0)

  if (available < request.quantity) {
    showToast('Not enough stock available for this request yet.')
    return
  }

  let remaining = request.quantity
  for (const item of matchingStock) {
    const taken = Math.min(item.quantity, remaining)
    item.quantity -= taken
    remaining -= taken
    if (remaining === 0) break
  }

  request.status = 'Assigned'
  render()
  showToast('Delivery claimed! The requested stock has been reserved.')
}

function openForm(type) {
  const dialog = document.querySelector('#entry-modal')
  const isDonation = type === 'donation'

  dialog.innerHTML = `
    <form id="entry-form" class="modal-form">
      <button type="button" class="modal-close" id="close-modal" aria-label="Close">×</button>
      <span class="eyebrow">${isDonation ? 'GROW THE DONATION POOL' : 'HELP A SHELTER'}</span>
      <h2>${isDonation ? 'Record a donation' : 'Create a shelter request'}</h2>
      <label>${isDonation ? 'Donation centre / source' : 'Shelter name'}
        <input name="name" required placeholder="${isDonation ? 'e.g. Pune Community Centre' : 'e.g. Hope Shelter'}">
      </label>
      <label>Item type
        <select name="category"><option>Blankets</option><option>Jackets</option></select>
      </label>
      <label>Number of pieces
        <input name="quantity" type="number" min="1" max="500" required placeholder="e.g. 10">
      </label>
      <label>Location
        <input name="location" required placeholder="e.g. Pune">
      </label>
      <button class="primary-button submit-button" type="submit">${isDonation ? 'Save donation' : 'Submit request'}</button>
    </form>
  `

  dialog.showModal()
  document.querySelector('#close-modal').addEventListener('click', () => dialog.close())

  dialog.querySelector('#entry-form').addEventListener('submit', event => {
    event.preventDefault()
    const form = new FormData(event.target)
    const name = String(form.get('name')).trim()
    const category = String(form.get('category'))
    const quantity = Number(form.get('quantity'))
    const location = String(form.get('location')).trim()

    if (!name || !location || !Number.isInteger(quantity) || quantity < 1) return

    if (isDonation) {
      inventory.push({ id: Date.now(), name: `${category} donation`, category, quantity, location, date: 'Just added' })
      dialog.close()
      render()
      showToast('Donation added to the collection pool!')
    } else {
      requests.push({ id: Date.now(), shelter: name, category, quantity, location, status: 'Open' })
      dialog.close()
      render()
      showToast('Shelter request added successfully!')
    }
  })
}

render()
