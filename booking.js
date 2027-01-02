
const SUPABASE_URL = "https://gqurgezuuytxrcmudnik.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdxdXJnZXp1dXl0eHJjbXVkbmlrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ2MTAyMjIsImV4cCI6MjA5MDE4NjIyMn0.1EW73snm3LvXPW0jK-g_-Klze0FyIbXI4dzv0J2XGr4";

const supabaseClient =
  window.supabase &&
  window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// =======================
// 📦 HELPERS
// =======================
function getTourDataById(tourId) {
  if (typeof MASTER_TOURS === "undefined" || !Array.isArray(MASTER_TOURS)) return null;
  return MASTER_TOURS.find((tour) => tour.id === tourId) || null;
}

function escHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));
}

const PCG_WHATSAPP = "18293319938";

async function fetchHotelesWeb() {
  if (!supabaseClient) return [];

  const { data, error } = await supabaseClient
  .from("hoteles")
  .select("*")
  .eq("activo", true) // el servidor solo acepta hoteles activos
  .order("nombre", { ascending: true });

  if (error) {
    console.error("Error cargando hoteles:", error);
    return [];
  }

  return data || [];
}

async function fetchProductoWebBySlug(slug) {
  if (!supabaseClient || !slug) return null;

  const { data, error } = await supabaseClient
    .from("productos")
    .select("*")
    .eq("slug", slug)
    .eq("activo_web", true)
    .single();

  if (error) {
    console.warn("Producto web no encontrado o inactivo:", slug, error);
    return null;
  }

  return data;
}

// El panel guarda algunas recogidas en 24 horas ("14:20"); el cliente ve "2:20 PM"
function formatPickup(pickup) {
  return String(pickup || "").replace(/^([01]\d|2[0-3]):([0-5]\d)$/, (_, h, m) =>
    `${h % 12 || 12}:${m} ${h < 12 ? "AM" : "PM"}`);
}

function getPickupForTour(hotelObj, tour, selectedTime = "") {
  if (!hotelObj || !hotelObj.pickups) return "";

  const pickups = hotelObj.pickups;

  const tourPickups =
    pickups[tour.id] ||
    pickups[tour.slug] ||
    pickups[tour.name] ||
    null;

  if (!tourPickups) return "";

  if (Array.isArray(tourPickups)) {
    return formatPickup(tourPickups.filter(Boolean)[0]);
  }

  if (typeof tourPickups === "object") {
    let pickup =
      tourPickups[selectedTime] ||
      tourPickups.default ||
      "";

    // Desde el panel, cada horario puede tener varios pickups guardados
    // (una lista); para la web mostramos el primero como sugerido.
    if (Array.isArray(pickup)) {
      pickup = pickup.filter(Boolean)[0] || "";
    }

    return formatPickup(pickup);
  }

  return formatPickup(tourPickups);
}

// =======================
// 🚀 MAIN
// =======================
// Algunas páginas llaman renderBookingWidget(), otras initBookingWidget()
// y otras ambas: se dibuja una sola vez.
let pcgWidgetStarted = false;

function initBookingWidget() {
  return renderBookingWidget();
}

async function renderBookingWidget() {
  if (pcgWidgetStarted) return;
  pcgWidgetStarted = true;

  const isMobile = window.innerWidth <= 768;

const widget = isMobile
  ? document.getElementById("booking-widget-mobile")
  : document.getElementById("booking-widget");

if (!widget) return;

  const tourKey = widget.dataset.tour;
  const baseTour = getTourDataById(tourKey) || {};

  // La base de datos (panel) es la única fuente de precios y disponibilidad.
  // Si el tour está desactivado en el panel, no se puede reservar online.
  const productoWeb = await fetchProductoWebBySlug(tourKey);

  if (!productoWeb) {
    const tourName = baseTour.name || "this tour";
    const waText = encodeURIComponent(`Hello PCG Tours, I'm interested in ${tourName}.`);
    widget.innerHTML = `
      <div class="booking-card">
        <p><strong>Online booking is not available for this tour right now.</strong></p>
        <p>Contact us and we'll help you with availability.</p>
        <a href="https://wa.me/${PCG_WHATSAPP}?text=${waText}" class="btn btn-primary booking-btn-full" target="_blank" rel="noopener noreferrer">
          Ask on WhatsApp
        </a>
      </div>
    `;
    return;
  }

// 👉 🔥 LLAMADA A LA GALERÍA (AQUÍ)
setTimeout(() => {
  renderGallery(tourKey, productoWeb);
}, 0);

const precioAdultoBase = Number(productoWeb.adulto ?? 0);
const precioNinoBase = Number(productoWeb.nino ?? 0);
const precioAdultoPromo = Number(productoWeb.precio_promo_adulto ?? 0);
const precioNinoPromo = Number(productoWeb.precio_promo_nino ?? 0);
const promoActiva = !!productoWeb.en_promocion && precioAdultoPromo > 0;

// Mismas reglas que cotizar_reserva() en Supabase
const tour = {
  ...baseTour,
  id: productoWeb.slug,
  name: productoWeb.nombre || baseTour.name,
  adult: promoActiva ? precioAdultoPromo : precioAdultoBase,
  child: promoActiva && precioNinoPromo > 0 ? precioNinoPromo : precioNinoBase,
  adultOriginal: precioAdultoBase,
  childOriginal: precioNinoBase,
  enPromocion: promoActiva,
  preciosBuggy: productoWeb.precios_buggy || null, // { personas en el buggy: precio del buggy }
  grupo: productoWeb.precio_grupo || null, // { precio, personas incluidas, extra por persona, maximo }
  times: productoWeb.horarios || []
};

// Barra fija móvil: precio y nombre siempre desde la base de datos
const mobileBarPrice = document.querySelector(".mobile-booking-bar .price");
if (mobileBarPrice) {
  mobileBarPrice.textContent = `From $${tour.adult} · ${tour.name}`;
}

const hotelesData = await fetchHotelesWeb();

let adults = 2;
let children = 0;
const buggies = { 2: 1 }; // { personas en el buggy: cantidad }, solo si el tour se cobra por buggy

const bookingState = {
  date: "",
  time: tour.times && tour.times.length ? tour.times[0] : "",
  hotel: "",
  isOtherHotel: false,
  otherHotel: "",
  fullName: "",
  email: "",
  phone: ""
};

const getTotal = () => {
  if (tour.grupo) return tour.grupo.precio + Math.max(0, adults + children - tour.grupo.personas) * tour.grupo.extra;
  return tour.preciosBuggy
    ? Object.entries(buggies).reduce((sum, [size, n]) => sum + n * tour.preciosBuggy[size], 0)
    : adults * tour.adult + children * tour.child;
};

const ridersLabel = (size) => Number(size) === 1 ? "1 rider" : `${size} riders`;

// "2 buggies (2 riders each), 1 buggy (1 rider)"
const getBuggiesText = () => Object.entries(buggies)
  .filter(([, n]) => n > 0)
  .map(([size, n]) => n === 1 ? `1 buggy (${ridersLabel(size)})` : `${n} buggies (${ridersLabel(size)} each)`)
  .join(", ");

const getCurrentPickupTime = () => {
  const hotel = hotelesData.find((h) => h.nombre === bookingState.hotel);
  return getPickupForTour(hotel, tour, bookingState.time);
};

// El servidor valida fecha (hora de RD), día, bloqueos, hora límite,
// horario y cupo, y devuelve el total real.
async function cotizar(dateStr) {
  if (!supabaseClient) {
    return { ok: false, error: "Booking service is not available. Please try again." };
  }

  const { data, error } = await supabaseClient.rpc("cotizar_reserva", {
    p_slug: tour.id,
    p_fecha: dateStr,
    p_hora: bookingState.time,
    p_adultos: adults,
    p_ninos: children,
    p_buggies: tour.preciosBuggy ? buggies : null
  });

  if (error || !data) {
    console.error("Quote error:", error);
    return { ok: false, error: "We could not check availability. Please try again." };
  }

  return data;
}

  
  // =======================
  // 📊 SUMMARY
  // =======================
  function getSummaryHtml() {
    return `
      <div class="booking-summary-card">
        <h4>Reservation summary</h4>
        <div class="booking-summary-list">
          <div><strong>Tour:</strong> ${escHtml(tour.name)}</div>
          <div><strong>Date:</strong> ${escHtml(bookingState.date) || "Not selected"}</div>
          <div><strong>Start time:</strong> ${escHtml(bookingState.time) || "To be confirmed"}</div>
          <div><strong>Hotel:</strong> ${escHtml(bookingState.hotel) || "Not selected"}</div>
          <div><strong>Pickup:</strong> ${escHtml(getCurrentPickupTime()) || "To be confirmed"}</div>
          ${tour.preciosBuggy ? `
          <div><strong>Buggies:</strong> ${getBuggiesText()}</div>
          <div><strong>Riders:</strong> ${adults}</div>
          ` : `
          <div><strong>Adults:</strong> ${adults}</div>
          <div><strong>Children:</strong> ${children}</div>
          `}
        </div>
        <div class="booking-summary-total">
          <span>Total</span>
          <strong>$${getTotal()} USD</strong>
        </div>
      </div>
    `;
  }

  // =======================
  // 💾 SAVE
  // =======================
  // Precio y estado los decide el servidor (crear_reserva_web en Supabase).
  async function saveReservation(payment, paypalOrderId = null) {
    if (!supabaseClient) {
      return { ok: false, error: "Booking service is not available. Please try again." };
    }

    const { data, error } = await supabaseClient.rpc("crear_reserva_web", {
      p_slug: tour.id,
      p_fecha: bookingState.date,
      p_hora: bookingState.time,
      p_adultos: adults,
      p_ninos: children,
      p_nombre: bookingState.fullName,
      p_email: bookingState.email,
      p_telefono: bookingState.phone,
      p_hotel: bookingState.hotel,
      p_pickup: getCurrentPickupTime() || "",
      p_metodo: payment,
      p_paypal_order_id: paypalOrderId,
      p_buggies: tour.preciosBuggy ? buggies : null
    });

    if (error || !data) {
      console.error("Reservation error:", error);
      return { ok: false, error: "We could not save your reservation. Please try again." };
    }

    return data;
  }

  // Envía el voucher por correo (Zoho). Si falla, la reserva sigue siendo
  // válida: el equipo la ve en el panel y puede reenviarlo desde allí.
  async function sendConfirmationEmail(reservationId) {
    if (!supabaseClient || !reservationId) return false;

    try {
      const { data, error } = await supabaseClient.functions.invoke("notificar-reserva", {
        body: { tipo: "nueva", fuente: "web", id: reservationId }
      });

      if (error) throw error;
      return !!data?.ok;
    } catch (err) {
      console.error("Confirmation email error:", err);
      return false;
    }
  }

  // =======================
  // 💳 PAYPAL
  // =======================
  function renderPayPalButtons(validateStep2) {
    const container = document.getElementById("paypal-button-container");

    if (!container) return;

    if (typeof paypal === "undefined") {
      container.innerHTML = `<p style="color:red;">PayPal failed to load.</p>`;
      return;
    }

    container.innerHTML = "";

    paypal.Buttons({
      onClick: (data, actions) => validateStep2() ? actions.resolve() : actions.reject(),

      createOrder: async function (data, actions) {
        // El monto sale del servidor, no del navegador
        const quote = await cotizar(bookingState.date);

        if (!quote.ok) {
          alert(quote.error);
          throw new Error(quote.error);
        }

        return actions.order.create({
          purchase_units: [
            {
              amount: {
                value: Number(quote.total).toFixed(2)
              },
              description: tour.name
            }
          ]
        });
      },

      onApprove: async function (data, actions) {
        // 1) Reservar primero (valida cupo). Si falla, NO se cobra.
        const result = await saveReservation("paypal", data.orderID);

        if (!result.ok) {
          alert(`${result.error}\n\nYou have not been charged.`);
          return;
        }

        // 2) Cobrar
        try {
          await actions.order.capture();
        } catch (err) {
          console.error("PayPal capture error:", err);
          alert("We could not complete the payment. Your spot is on hold and our team will contact you.");
          return;
        }

        window.pcgTrack?.("purchase", { id: "PCG-W" + result.id, value: Number(result.total), items: [{ item_id: tour.slug, item_name: tour.name, quantity: adults + children }] });

        const emailSent = await sendConfirmationEmail(result.id);

        alert(
          emailSent
            ? `Payment completed ✅\n\nBooking #${result.id} — we sent your voucher to ${bookingState.email}.`
            : `Payment completed ✅\n\nBooking #${result.id} — we will send your voucher shortly.`
        );
        window.location.reload();
      },

      onError: function (err) {
        console.error("PayPal error:", err);
        alert("Error with PayPal checkout.");
      }
    }).render("#paypal-button-container");
  }

  
  // =======================
  // 🥇 STEP 1
  // =======================
  // Quita acentos y mayúsculas para que "melia" encuentre "Meliá"
  const plain = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  // Sin duración en el panel, se usa la de "quick_info" ("⏱ 4 hours"); si tampoco hay, no se muestra.
  const duration = productoWeb.contenido?.duracion ||
    (productoWeb.contenido?.quick_info || [])
      .find((info) => info.startsWith("⏱") && /hour|min|day/i.test(info))
      ?.replace(/^⏱\uFE0F?\s*/, "") || "";

  const dias = productoWeb.dias_disponibles || [];
  const daysText = dias.length && dias.length < 7
    ? `Available: ${dias.map((dia) => dia[0].toUpperCase() + dia.slice(1, 3)).join(", ")}`
    : "";

  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const getPassengersText = () => tour.preciosBuggy
    ? getBuggiesText() || "Choose your buggies"
    : plural(adults, "adult", "adults") + (children ? `, ${plural(children, "child", "children")}` : "");

  function renderStep1() {
    widget.innerHTML = `
      <div class="booking-card booking-form">
        <div class="booking-price-top">
          <span class="booking-price-label">From</span>
          ${tour.enPromocion ? `
            <strong style="color:#e11d48;">$${tour.adult} USD</strong>
            ${tour.preciosBuggy
              ? `<span><s style="opacity:0.6;">$${tour.adultOriginal} USD</s> riding alone</span>`
              : `<span style="text-decoration:line-through; opacity:0.6;">$${tour.adultOriginal} USD</span>`}
          ` : `
            <strong>$${tour.adult} USD</strong>
          `}
          <small>${tour.grupo ? `Private group, up to ${tour.grupo.personas} people` : tour.preciosBuggy ? "Per person, 2 sharing a buggy" : "Price per adult"}</small>
        </div>

        <section class="booking-section">
          <h4>Date and time</h4>
          <div class="booking-box">
            <label for="booking-date">Choose the date</label>
            <input type="date" id="booking-date" value="${bookingState.date}" aria-describedby="spots-warning" />
          </div>
          ${daysText ? `<p class="booking-hint">${daysText}</p>` : ""}
          <p id="spots-warning" class="booking-hint" aria-live="polite"></p>

          <div class="booking-box-grid">
            ${tour.times.length ? `
            <div class="booking-box">
              <label for="booking-time">Choose the start time</label>
              <select id="booking-time">
                ${tour.times.map((time) => `
                  <option value="${escHtml(time)}" ${bookingState.time === time ? "selected" : ""}>${escHtml(time)}</option>
                `).join("")}
              </select>
            </div>
            ` : ""}
            ${duration ? `
            <div class="booking-box">
              <span class="booking-box-label">Duration</span>
              <span>${escHtml(duration)}</span>
            </div>
            ` : ""}
          </div>
        </section>

        <section class="booking-section">
          <h4>Pickup location</h4>
          <button type="button" class="booking-box booking-box-btn" id="hotel-toggle" aria-expanded="false" aria-controls="hotel-panel">
            <span class="booking-box-label">Hotel list</span>
            <span id="hotel-text"></span>
          </button>
          <div class="booking-panel" id="hotel-panel" hidden>
            <input type="search" id="hotel-search" class="booking-input" placeholder="Search your hotel" aria-label="Search your hotel" autocomplete="off" />
            <div class="booking-hotel-list" id="hotel-list"></div>
            <button type="button" class="booking-hotel-option" id="hotel-other-btn"><strong>My hotel or Airbnb is not listed</strong></button>
          </div>
          <div class="booking-box" id="hotel-other-box" hidden>
            <label for="hotel-other">Hotel name or address</label>
            <input type="text" id="hotel-other" maxlength="100" value="${escHtml(bookingState.otherHotel)}" />
          </div>
          <p id="pickup-text" class="booking-hint" aria-live="polite"></p>
        </section>

        <fieldset class="booking-section" id="passengers-section">
          <h4>Passengers and options</h4>
          <button type="button" class="booking-box booking-box-btn" id="passengers-toggle" aria-expanded="false" aria-controls="passengers-panel">
            <span class="booking-box-label">${tour.preciosBuggy ? "Choose your buggies" : "Choose the number of passengers"}</span>
            <span id="passengers-text"></span>
          </button>
          <div class="booking-panel" id="passengers-panel" hidden>
            ${tour.preciosBuggy ? `
            ${Object.entries(tour.preciosBuggy).map(([size, price]) => `
            <div class="booking-person-row">
              <div>
                <strong>Buggy for ${escHtml(size)}</strong>
                <span>$${Number(price)} USD per buggy · ${Number(size) === 1 ? "riding alone" : `${escHtml(size)} people in the same buggy`}</span>
              </div>
              <div class="qty-control">
                <button type="button" class="qty-btn" data-type="buggy" data-size="${escHtml(size)}" data-action="minus" aria-label="Remove a buggy for ${escHtml(size)}">−</button>
                <span data-buggy-count="${escHtml(size)}">${buggies[size] || 0}</span>
                <button type="button" class="qty-btn" data-type="buggy" data-size="${escHtml(size)}" data-action="plus" aria-label="Add a buggy for ${escHtml(size)}">+</button>
              </div>
            </div>
            `).join("")}
            <p id="buggy-summary" class="booking-hint" aria-live="polite"></p>
            <small>Children over 3 count as a rider. Traveling with a younger child? Message us on WhatsApp first.</small>
            ` : `
            <div class="booking-person-row">
              <div>
                <strong>Adults</strong>
                <span>${tour.grupo ? "" : tour.enPromocion && tour.adultOriginal > tour.adult ? `<s style="opacity:0.6;">$${tour.adultOriginal}</s> $${tour.adult} USD each` : `$${tour.adult} USD each`}</span>
              </div>
              <div class="qty-control">
                <button type="button" class="qty-btn" data-type="adult" data-action="minus" aria-label="Remove an adult">−</button>
                <span id="adult-count">${adults}</span>
                <button type="button" class="qty-btn" data-type="adult" data-action="plus" aria-label="Add an adult">+</button>
              </div>
            </div>

            <div class="booking-person-row">
              <div>
                <strong>Children</strong>
                <span>${tour.grupo ? "Count as one person each" : tour.enPromocion && tour.childOriginal > tour.child ? `<s style="opacity:0.6;">$${tour.childOriginal}</s> $${tour.child} USD each` : `$${tour.child} USD each`}</span>
              </div>
              <div class="qty-control">
                <button type="button" class="qty-btn" data-type="child" data-action="minus" aria-label="Remove a child">−</button>
                <span id="child-count">${children}</span>
                <button type="button" class="qty-btn" data-type="child" data-action="plus" aria-label="Add a child">+</button>
              </div>
            </div>
            ${tour.grupo ? `<small>$${tour.grupo.precio} USD total for 1 to ${tour.grupo.personas} people. From person ${tour.grupo.personas + 1}, $${tour.grupo.extra} USD each. Maximum ${tour.grupo.maximo} people.</small>` : ""}
            `}
            <button type="button" class="booking-apply-btn" id="passengers-apply">Apply</button>
          </div>
        </fieldset>

        <div class="booking-total-box">
          <span>Total</span>
          <strong id="booking-total"></strong>
        </div>

        <p id="booking-error" class="booking-error" role="alert"></p>

        <div class="booking-actions">
          <button type="button" id="booking-next-btn" class="btn btn-primary booking-btn-full">
            Next
          </button>
        </div>
      </div>
    `;

    const byId = (id) => document.getElementById(id);
    const dateEl = byId("booking-date");
    const timeEl = byId("booking-time"); // no existe si el tour no tiene horarios
    const nextBtn = byId("booking-next-btn");
    const spotsBox = byId("spots-warning");
    const hotelSearch = byId("hotel-search");
    const hotelOther = byId("hotel-other");
    const errorEl = byId("booking-error");

    function setOpen(name, open) {
      byId(`${name}-panel`).hidden = !open;
      byId(`${name}-toggle`).setAttribute("aria-expanded", open);
    }

    async function updateSpots() {
      if (!bookingState.date) return;

      const { date, time } = bookingState;
      const quote = await cotizar(date);

      // Llegó tarde: el cliente ya cambió la fecha, la hora o de paso
      if (date !== bookingState.date || time !== bookingState.time || !spotsBox.isConnected) return;

      const remaining = quote.restantes ?? null;

      if (!quote.ok && remaining === null) {
        spotsBox.innerHTML = `<span style="color:#b91c1c;">${escHtml(quote.error)}</span>`;
      } else if (remaining === null) {
        spotsBox.innerHTML = "";
      } else if (remaining <= 0) {
        spotsBox.innerHTML = `<span style="color:#b91c1c;">❌ Sold out</span>`;
      } else if (remaining <= 5) {
        spotsBox.innerHTML = `<span style="color:#b45309;">⚠️ Only ${remaining} spots left</span>`;
      } else {
        spotsBox.innerHTML = `<span style="color:#15803d;">✅ Available</span>`;
      }
    }

    function updateHotelList() {
      const words = plain(hotelSearch.value).split(/\s+/).filter(Boolean);
      const found = hotelesData.filter((hotel) => words.every((word) => plain(hotel.nombre).includes(word)));

      byId("hotel-list").innerHTML = found.map((hotel) => `
        <button type="button" class="booking-hotel-option" data-hotel="${escHtml(hotel.nombre)}">
          <span>${escHtml(hotel.nombre)}</span>
          <small>${escHtml(getPickupForTour(hotel, tour, bookingState.time))}</small>
        </button>
      `).join("") || `<p class="booking-hint">No hotel found with that name.</p>`;
    }

    function updateHotel() {
      const other = bookingState.isOtherHotel;
      const pickup = getCurrentPickupTime();
      byId("hotel-text").textContent = other
        ? "My hotel is not listed"
        : [bookingState.hotel || "Choose your hotel", pickup && (pickup.startsWith("Not available") ? pickup : `Pickup ${pickup}`)].filter(Boolean).join(" · ");
      byId("hotel-other-box").hidden = !other;
      byId("pickup-text").textContent = (bookingState.hotel || other) && !pickup
        ? "Pickup: we will confirm the time by WhatsApp"
        : "";
      byId("passengers-section").disabled = !bookingState.hotel;
    }

    function updateTotals() {
      if (tour.preciosBuggy) {
        adults = Object.entries(buggies).reduce((sum, [size, n]) => sum + size * n, 0);
        widget.querySelectorAll("[data-buggy-count]").forEach((el) => {
          el.textContent = buggies[el.dataset.buggyCount] || 0;
        });
        byId("buggy-summary").textContent = adults
          ? `${getBuggiesText()} · ${adults} ${adults === 1 ? "person" : "people"} in total`
          : "Add at least one buggy.";
      } else {
        byId("adult-count").textContent = adults;
        byId("child-count").textContent = children;
      }
      byId("passengers-text").textContent = getPassengersText();
      byId("booking-total").textContent = `$${getTotal()} USD`;
    }

    dateEl.addEventListener("change", () => {
      bookingState.date = dateEl.value;
      errorEl.textContent = "";
      spotsBox.innerHTML = "";
      updateSpots();
    });

    timeEl?.addEventListener("change", () => {
      bookingState.time = timeEl.value;
      updateHotelList();
      updateHotel();
      updateSpots();
    });

    ["hotel", "passengers"].forEach((name) => {
      byId(`${name}-toggle`).addEventListener("click", () => setOpen(name, byId(`${name}-panel`).hidden));
      byId(`${name}-panel`).addEventListener("keydown", (e) => {
        if (e.key !== "Escape") return;
        setOpen(name, false);
        byId(`${name}-toggle`).focus();
      });
    });

    hotelSearch.addEventListener("input", updateHotelList);

    byId("hotel-list").addEventListener("click", (e) => {
      const option = e.target.closest("[data-hotel]");
      if (!option) return;
      bookingState.isOtherHotel = false;
      bookingState.hotel = option.dataset.hotel;
      errorEl.textContent = "";
      setOpen("hotel", false);
      updateHotel();
      byId("hotel-toggle").focus();
    });

    // El servidor solo acepta un hotel fuera de la lista si empieza por "Other: "
    function readOtherHotel() {
      bookingState.otherHotel = hotelOther.value.replace(/[<>"]/g, "").trim();
      bookingState.hotel = bookingState.otherHotel.length >= 3 ? `Other: ${bookingState.otherHotel}` : "";
      updateHotel();
    }

    byId("hotel-other-btn").addEventListener("click", () => {
      bookingState.isOtherHotel = true;
      setOpen("hotel", false);
      readOtherHotel();
      hotelOther.focus();
    });

    hotelOther.addEventListener("input", readOtherHotel);

    byId("passengers-apply").addEventListener("click", () => {
      setOpen("passengers", false);
      byId("passengers-toggle").focus();
    });

    widget.querySelectorAll(".qty-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const type = btn.dataset.type;
        const action = btn.dataset.action;

        if (tour.grupo && action === "plus" && adults + children >= tour.grupo.maximo) return;

        if (type === "buggy") {
          const size = btn.dataset.size;
          buggies[size] = Math.max(0, (buggies[size] || 0) + (action === "plus" ? 1 : -1));
        }

        if (type === "adult") {
          if (action === "plus") adults++;
          if (action === "minus" && adults > 1) adults--;
        }

        if (type === "child") {
          if (action === "plus") children++;
          if (action === "minus" && children > 0) children--;
        }

        updateTotals();
      });
    });

    nextBtn.addEventListener("click", async () => {
      const fail = (message, el) => {
        errorEl.textContent = message;
        el?.focus();
      };

      if (!bookingState.date) return fail("Please choose the date.", dateEl);
      if (!bookingState.hotel) {
        return bookingState.isOtherHotel
          ? fail("Please write your hotel name or address.", hotelOther)
          : fail("Please choose your hotel.", byId("hotel-toggle"));
      }
      // Hoteles que no tienen ese turno: su recogida empieza por "Not available" (ver SQL de los delfines)
      const pickup = getCurrentPickupTime();
      if (pickup.startsWith("Not available")) return fail(`Your hotel: ${pickup}.`, timeEl);
      if (!adults) return fail("Please add at least one buggy.", byId("passengers-toggle"));

      errorEl.textContent = "";
      nextBtn.disabled = true;
      const quote = await cotizar(bookingState.date);
      nextBtn.disabled = false;

      if (!quote.ok) return fail(quote.error);

      renderStep2();
    });

    const today = new Date();
    dateEl.min = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, "0"), String(today.getDate()).padStart(2, "0")].join("-");

    updateHotelList();
    updateHotel();
    updateTotals();
    updateSpots();
  }

  // =======================
  // 🥈 STEP 2
  // =======================
  function renderStep2() {
    window.pcgTrack?.("begin_checkout", { value: Number(getTotal()), items: [{ item_id: tour.slug, item_name: tour.name, quantity: adults + children }] });
    widget.innerHTML = `
      <div class="booking-card booking-step-two">
        ${getSummaryHtml()}

        <h4>Your details</h4>
        <div class="booking-box">
          <label for="booking-fullname">Full name</label>
          <input
            type="text"
            id="booking-fullname" autocomplete="name"
            value="${escHtml(bookingState.fullName)}"
            placeholder="Enter your full name"
          />
        </div>

        <div class="booking-box">
          <label for="booking-email">Email</label>
          <input
            type="email"
            id="booking-email" autocomplete="email"
            value="${escHtml(bookingState.email)}"
            placeholder="Enter your email"
          />
        </div>

        <div class="booking-box">
          <label for="booking-phone">Phone</label>
          <input
            type="tel"
            id="booking-phone" autocomplete="tel"
            value="${escHtml(bookingState.phone)}"
            placeholder="Enter your phone number"
          />
        </div>

        <p id="booking-error" class="booking-error" role="alert"></p>

        <div class="booking-payment-box">
          <h4>Payment method</h4>

          <div class="booking-payment-note">
            <small>Pay online instantly with PayPal or confirm your booking in cash.</small>
          </div>

          <div id="paypal-button-container" class="paypal-container"></div>

          <button type="button" id="cash-btn" class="btn booking-btn-full booking-cash-btn">
            Confirm cash
          </button>
        </div>

        <div class="booking-actions booking-actions-split">
          <button type="button" id="booking-back-btn" class="btn booking-back-btn">
            Back
          </button>
        </div>
      </div>
    `;

    const fullNameEl = document.getElementById("booking-fullname");
    const emailEl = document.getElementById("booking-email");
    const phoneEl = document.getElementById("booking-phone");
    const backBtn = document.getElementById("booking-back-btn");
    const cashBtn = document.getElementById("cash-btn");

    function savePersonalData() {
      bookingState.fullName = fullNameEl.value.trim();
      bookingState.email = emailEl.value.trim();
      bookingState.phone = phoneEl.value.trim();
    }

    function validateStep2() {
      savePersonalData();

      // Mismas reglas que crear_reserva_web en Supabase
      const [message, el] =
        bookingState.fullName.length < 2 ? ["Please write your full name.", fullNameEl]
        : !/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]{2,}$/.test(bookingState.email) ? ["Please check your email. We send your voucher there.", emailEl]
        : bookingState.phone.length < 5 ? ["Please write your phone number.", phoneEl]
        : [""];

      document.getElementById("booking-error").textContent = message;
      el?.focus();
      return !message;
    }

    backBtn.addEventListener("click", () => {
      savePersonalData();
      renderStep1();
    });

    cashBtn.addEventListener("click", async () => {
      if (!validateStep2()) return;

      cashBtn.disabled = true;
      cashBtn.textContent = "Saving reservation...";

      const result = await saveReservation("cash");

      if (!result.ok) {
        alert(result.error);
        cashBtn.disabled = false;
        cashBtn.textContent = "Confirm cash";
        return;
      }

      cashBtn.textContent = "Sending your voucher...";
      window.pcgTrack?.("purchase", { id: "PCG-W" + result.id, value: Number(result.total), items: [{ item_id: tour.slug, item_name: tour.name, quantity: adults + children }] });
      await sendConfirmationEmail(result.id);

      const pickupTime = getCurrentPickupTime();

      const message =
        `Hello PCG Tours, I want to confirm my reservation in cash. ` +
        `Tour: ${tour.name}. ` +
        `Date: ${bookingState.date}. ` +
        `Start time: ${bookingState.time || "To be confirmed"}. ` +
        `Hotel: ${bookingState.hotel}. ` +
        `Pickup: ${pickupTime || "To be confirmed"}. ` +
        (tour.preciosBuggy
          ? `Buggies: ${getBuggiesText()}. Riders: ${adults}. `
          : `Adults: ${adults}. Children: ${children}. `) +
        `Name: ${bookingState.fullName}. ` +
        `Email: ${bookingState.email}. ` +
        `Phone: ${bookingState.phone}. ` +
        `Total: $${result.total} USD. ` +
        `Booking #${result.id}.`;

      const whatsappUrl = `https://wa.me/${PCG_WHATSAPP}?text=${encodeURIComponent(message)}`;
      window.location.href = whatsappUrl;
    });

    renderPayPalButtons(validateStep2);
  }

  renderStep1();
}


// 🔹 LIGHTBOX (usa la lista dinámica window.__pcgGalleryImages si existe)
document.addEventListener("DOMContentLoaded", () => {
  // En tour.html la galería se inserta después de cargar la página,
  // así que se busca en el momento del clic y no al iniciar.
  const getGallery = () => document.querySelector(".tour-gallery-gyg");

  const lightbox = document.getElementById("tourLightbox");
  const lightboxImage = document.getElementById("lightboxImage");
  const lightboxCounter = document.getElementById("lightboxCounter");
  const lightboxClose = document.getElementById("lightboxClose");
  const lightboxPrev = document.getElementById("lightboxPrev");
  const lightboxNext = document.getElementById("lightboxNext");

  if (!lightbox) return;

  function getImages() {
    if (Array.isArray(window.__pcgGalleryImages) && window.__pcgGalleryImages.length) {
      return window.__pcgGalleryImages;
    }
    const gallery = getGallery();
    if (!gallery) return [];
    return Array.from(gallery.querySelectorAll("img")).map((img) => ({
      src: img.src,
      alt: img.alt || "Gallery image"
    }));
  }

  let currentIndex = 0;

  function updateLightbox(index) {
    const images = getImages();
    if (!images.length) return;
    lightboxImage.src = images[index].src;
    lightboxImage.alt = images[index].alt;
    lightboxCounter.textContent = `${index + 1} / ${images.length}`;
  }

  function openLightbox(index) {
    currentIndex = index;
    updateLightbox(currentIndex);
    lightbox.classList.add("is-open");
    lightbox.setAttribute("aria-hidden", "false");
    document.body.classList.add("lightbox-open");
  }

  function closeLightbox() {
    lightbox.classList.remove("is-open");
    lightbox.setAttribute("aria-hidden", "true");
    document.body.classList.remove("lightbox-open");
  }

  function showPrev() {
    const n = getImages().length;
    if (!n) return;
    currentIndex = (currentIndex - 1 + n) % n;
    updateLightbox(currentIndex);
  }

  function showNext() {
    const n = getImages().length;
    if (!n) return;
    currentIndex = (currentIndex + 1) % n;
    updateLightbox(currentIndex);
  }

  // Delegación: funciona aunque las imágenes se reemplacen desde el panel
  document.addEventListener("click", (e) => {
    const gallery = e.target.closest(".tour-gallery-gyg");
    if (!gallery) return;

    if (e.target.closest(".tour-gallery-more")) {
      openLightbox(0);
      return;
    }

    const img = e.target.closest("img");
    if (!img) return;

    const all = Array.from(gallery.querySelectorAll("img"));
    const idx = all.indexOf(img);
    openLightbox(idx >= 0 ? idx : 0);
  });

  lightboxClose.addEventListener("click", closeLightbox);
  lightboxPrev.addEventListener("click", showPrev);
  lightboxNext.addEventListener("click", showNext);

  lightbox.addEventListener("click", (e) => {
    if (e.target === lightbox) closeLightbox();
  });

  document.addEventListener("keydown", (e) => {
    if (!lightbox.classList.contains("is-open")) return;

    if (e.key === "Escape") closeLightbox();
    if (e.key === "ArrowLeft") showPrev();
    if (e.key === "ArrowRight") showNext();
  });
});

// 🔹 FETCH GALERÍA
async function fetchTourImages(tourId) {
  if (!supabaseClient) return [];

  const { data, error } = await supabaseClient
    .from("tour_images")
    .select("*")
    .eq("tour_id", tourId)
    .order("orden", { ascending: true });

  if (error) {
    console.error(error);
    return [];
  }

  return data;
}

// 🔹 RENDER GALERÍA
// Fuente principal: productos.imagenes_urls (lo que sube el panel).
// Respaldo: tabla tour_images. Si no hay nada, se queda el HTML original.
function resolveImageUrl(u) {
  if (typeof u !== "string") return "";
  const clean = u.trim();
  if (!clean) return "";
  if (/^(https?:)?\/\//i.test(clean) || clean.startsWith("data:")) return clean;
  try {
    return new URL(clean.replace(/^\/+/, ""), window.location.origin + "/").href;
  } catch (e) {
    return clean;
  }
}

// Quita las fotos que dan error (rutas viejas que ya no existen).
// Una foto que solo tarda en cargar se mantiene: lo que se descarta es el error, no la lentitud.
function soloImagenesQueCargan(urls, timeoutMs = 4000) {
  return Promise.all(urls.map((u) => new Promise((resolve) => {
    const img = new Image();
    const t = setTimeout(() => resolve(u), timeoutMs);
    img.onload = () => { clearTimeout(t); resolve(u); };
    img.onerror = () => { clearTimeout(t); resolve(null); };
    img.src = u;
  }))).then((ok) => ok.filter(Boolean));
}

async function renderGallery(tourId, productoWeb) {
  let urls = [];

  if (productoWeb && Array.isArray(productoWeb.imagenes_urls)) {
    urls = productoWeb.imagenes_urls.map(resolveImageUrl).filter(Boolean);
  }

  if (!urls.length) {
    const rows = await fetchTourImages(tourId);
    urls = rows.map((r) => resolveImageUrl(r.url)).filter(Boolean);
  }

  urls = await soloImagenesQueCargan(urls);

  const galleryBox = document.querySelector(".tour-gallery-gyg");

  // Ninguna foto válida → se oculta la galería en vez de mostrar recuadros rotos
  if (!urls.length) {
    if (galleryBox) galleryBox.style.setProperty("display", "none", "important");
    return;
  }
  if (galleryBox) galleryBox.style.removeProperty("display");

  const mainImg = document.querySelector(".tour-gallery-main img");
  const grid = document.querySelector(".tour-gallery-grid");

  if (!mainImg) return;

  const alt = (productoWeb && productoWeb.nombre) || tourId;

  mainImg.src = urls[0];
  mainImg.alt = alt;

  if (grid) {
    const moreBtn = grid.querySelector(".tour-gallery-more");
    const mostrar = (el, si) => si ? el.style.removeProperty("display") : el.style.setProperty("display", "none", "important");
    if (moreBtn) mostrar(moreBtn, urls.length > 4);
    mostrar(grid, urls.length > 1);

    grid.querySelectorAll("img").forEach((img) => img.remove());

    urls.slice(1, 4).forEach((url, i) => {
      const img = document.createElement("img");
      img.src = url;
      img.alt = `${alt} ${i + 2}`;
      img.loading = "lazy";
      grid.insertBefore(img, moreBtn || null);
    });
  }

  window.__pcgGalleryImages = urls.map((url, i) => ({
    src: url,
    alt: `${alt} ${i + 1}`
  }));
}
