const formatINR = (num) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Math.round(num || 0));

function getFormData(form) {
	const fd = new FormData(form);
	const obj = {};
	fd.forEach((v, k) => obj[k] = v);
	// amenities via toggle buttons
	const amenities = {};
	(form.querySelectorAll('.toggle[data-key]') || []).forEach(btn => {
		const key = btn.getAttribute('data-key');
		amenities[key] = btn.classList.contains('active');
	});
	obj.amenities = amenities;
	// derive explicit month if not set
	if (!obj.checkin_month && obj.checkin) {
		const d = new Date(obj.checkin);
		obj.checkin_month = (d.getMonth() + 1).toString();
	}
	return obj;
}

function renderResult(data) {
	const box = document.getElementById('result');
	box.classList.remove('hidden');
	box.innerHTML = `
		<div class="result-box">
			<div>
				<div class="muted">Predicted Price</div>
				<div class="price-big">${formatINR(data.predicted_price)}</div>
				<div class="muted">Avg Market: ${formatINR(data.avg_price)} • Delta: ${data.market_delta_pct}%</div>
				<div style="margin-top:8px">
					<button id="breakdownBtn" class="btn btn-outline" type="button">Breakdown Price</button>
				</div>
			</div>
			<div class="breakdown">
				<div>Base: ${formatINR(data.breakdown.base)}</div>
				<div>Amenities: ${formatINR(data.breakdown.amenities)}</div>
				<div>Season: ${data.breakdown.season.label} (${data.breakdown.season.percent})</div>
				<div>Day Type: ${data.breakdown.weekday_weekend.label} (${data.breakdown.weekday_weekend.percent})</div>
				<div id="breakdownPanel" class="breakdown-panel"></div>
			</div>
		</div>
	`;

	// Render detailed breakdown panel
	const panel = document.getElementById('breakdownPanel');
	const amenDetail = data.breakdown.amenities_detail || {};
	const amenityLabel = { ac:'AC', bar:'Bar', breakfast:'Breakfast', gym:'Gym', parking:'Parking', pool:'Pool', room_service:'Room Service', spa:'Spa', wifi:'WiFi' };
	const amenKeys = Object.keys(amenDetail).sort((a,b)=>{
		const order = ['ac','bar','breakfast','gym','parking','pool','room_service','spa','wifi'];
		return order.indexOf(a) - order.indexOf(b);
	});
	const listItems = amenKeys.map(k => `<li><span>${amenityLabel[k] || k}</span><span>${formatINR(amenDetail[k])}</span></li>`).join('');
	panel.innerHTML = `
		<div class="muted" style="margin-top:4px;">Detailed breakdown</div>
		<ul class="breakdown-list">
			<li><span>Room Base</span><span>${formatINR(data.breakdown.base)}</span></li>
			${listItems}
			<li><span><strong>Total Amenities</strong></span><span><strong>${formatINR(data.breakdown.amenities)}</strong></span></li>
		</ul>
	`;

	const btn = document.getElementById('breakdownBtn');
	btn.addEventListener('click', () => {
		panel.classList.toggle('show');
		btn.textContent = panel.classList.contains('show') ? 'Hide Breakdown' : 'Breakdown Price';
	});
}

function showToast(message) {
	const t = document.createElement('div');
	t.className = 'toast';
	t.textContent = message;
	document.body.appendChild(t);
	setTimeout(() => t.remove(), 3000);
}

async function bookHotel(hotel) {
	try {
		const res = await fetch('/book', {
			method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hotel_id: hotel.id })
		});
		const data = await res.json();
		if (data && data.status === 'confirmed') {
			showToast('Booking confirmed');
		} else {
			showToast('Booking failed');
		}
	} catch(e) {
		showToast('Booking failed');
	}
}

function renderHotels(hotels) {
	const wrap = document.getElementById('hotels');
	wrap.innerHTML = '';
	const amenityOrder = ['ac','bar','breakfast','gym','parking','pool','room_service','spa','wifi'];
	const amenityLabel = { ac:'AC', bar:'Bar', breakfast:'Breakfast', gym:'Gym', parking:'Parking', pool:'Pool', room_service:'Room Service', spa:'Spa', wifi:'WiFi' };
	hotels.forEach(h => {
		const card = document.createElement('div');
		card.className = 'hotel-card';
		card.innerHTML = `
			<img class="hotel-image" src="${h.image}" alt="${h.name}" onerror="this.onerror=null;this.src='https://images.unsplash.com/photo-1445019980597-93fa8acb246c?w=1200';">
			<div class="hotel-body">
				<div class="hotel-name">${h.name}</div>
				<div class="hotel-meta">
					<div class="hotel-city">${h.city}</div>
					<div>⭐ ${h.rating.toFixed(1)}</div>
				</div>
				<div class="hotel-meta">
					<div class="hotel-city">${formatINR(h.price)}/night</div>
					<button class="btn btn-primary book-btn" type="button">Book</button>
				</div>
				<div class="hotel-amen"></div>
			</div>
		`;
		card.style.cursor = 'pointer';
		card.addEventListener('click', () => {
			window.location.href = `/hotel/${encodeURIComponent(h.id)}`;
		});
		wrap.appendChild(card);

		// render amenities in consistent order and labels
		const amenWrap = card.querySelector('.hotel-amen');
		const keys = Array.isArray(h.amenities) ? h.amenities.slice() : [];
		keys.sort((a,b) => amenityOrder.indexOf(a) - amenityOrder.indexOf(b));
		keys.slice(0,6).forEach(k => {
			const span = document.createElement('span');
			span.className = 'chip';
			span.textContent = amenityLabel[k] || k;
			amenWrap.appendChild(span);
		});
		// handle book click (prevent card navigation)
		const bookBtn = card.querySelector('.book-btn');
		bookBtn.addEventListener('click', (e) => {
			e.stopPropagation();
			bookHotel(h);
		});
	});
}

document.addEventListener('DOMContentLoaded', () => {
	const form = document.getElementById('searchForm');
	const predictBtn = document.getElementById('predictBtn');
	if (!form || !predictBtn) return;

	// Toggle button interactions
	(form.querySelectorAll('.toggle[data-key]') || []).forEach(btn => {
		btn.addEventListener('click', (e) => {
			e.stopPropagation();
			const active = btn.classList.toggle('active');
			btn.setAttribute('aria-pressed', active ? 'true' : 'false');
		});
	});

	predictBtn.addEventListener('click', async () => {
		const payload = getFormData(form);
		predictBtn.disabled = true; predictBtn.textContent = 'Predicting...';
		try {
			const res = await fetch('/predict', {
				method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
			});
			const data = await res.json();
			renderResult(data);
			renderHotels(data.suggested_hotels || []);
		} catch (e) {
			alert('Failed to predict. Please try again.');
		} finally {
			predictBtn.disabled = false; predictBtn.textContent = 'Predict Price';
		}
	});
});



