
import { useCallback, useEffect, useMemo, useState } from "react";
import "./App.css";

// Deployed Render backend API
const API = "https://smartparkingfinder-seti.onrender.com/api";

function App() {
  const [driverId, setDriverId] = useState("driver-1");
  const [slots, setSlots] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [history, setHistory] = useState([]);
  const [admin, setAdmin] = useState(null);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(Date.now());

  const [search, setSearch] = useState("");
  const [slotFilter, setSlotFilter] = useState("all");
  const [showHistory, setShowHistory] = useState(false);
  const [notifications, setNotifications] = useState([]);

  // Safely read JSON responses
  async function readResponse(response) {
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        data.message || `Server error: ${response.status}`
      );
    }

    return data;
  }

  // Load slots, reservations, history and admin data
  const loadData = useCallback(async () => {
    try {
      const safeDriverId = encodeURIComponent(driverId.trim());

      const [slotResponse, reservationResponse] =
        await Promise.all([
          fetch(`${API}/slots`),
          fetch(`${API}/reservations/${safeDriverId}`)
        ]);

      const [slotData, reservationData] = await Promise.all([
        readResponse(slotResponse),
        readResponse(reservationResponse)
      ]);

      if (
        !Array.isArray(slotData) ||
        !Array.isArray(reservationData)
      ) {
        throw new Error("Invalid data received from the server.");
      }

      setSlots(slotData);
      setReservations(reservationData);
      setError("");

      // Load booking history separately
      try {
        const response = await fetch(
          `${API}/history/${safeDriverId}`
        );

        if (response.ok) {
          const data = await response.json();
          setHistory(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.warn("Booking history unavailable:", err.message);
      }

      // Load admin summary separately
      try {
        const response = await fetch(`${API}/admin/summary`);

        if (response.ok) {
          const data = await response.json();
          setAdmin(data);
        }
      } catch (err) {
        console.warn("Admin summary unavailable:", err.message);
      }
    } catch (err) {
      console.error("Loading error:", err);

      setError(
        err.message === "Failed to fetch"
          ? "Cannot connect to the backend. Please check the server."
          : err.message || "Unable to load parking information."
      );
    }
  }, [driverId]);

  // Initial loading and automatic refresh
  useEffect(() => {
    loadData();

    const refreshTimer = setInterval(loadData, 2000);

    const clockTimer = setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => {
      clearInterval(refreshTimer);
      clearInterval(clockTimer);
    };
  }, [loadData]);

  // Manual refresh
  async function handleRefresh() {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }

  // Reserve, check-in, cancel and checkout
  async function performAction(
    url,
    method = "POST",
    extraData = {}
  ) {
    if (!driverId.trim()) {
      setError("Please enter a Driver ID first.");
      return;
    }

    setLoading(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch(`${API}${url}`, {
        method,
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          driverId: driverId.trim(),
          ...extraData
        })
      });

      const result = await readResponse(response);

      const notice = `${new Date().toLocaleTimeString()} — ${
        result.message || "Updated successfully"
      }`;

      setMessage(result.message || "Updated successfully");

      setNotifications((current) =>
        [notice, ...current].slice(0, 8)
      );

      await loadData();
    } catch (err) {
      console.error("Action error:", err);

      setError(
        err.message === "Failed to fetch"
          ? "Unable to contact the backend. Please try again."
          : err.message || "Something went wrong."
      );

      await loadData();
    } finally {
      setLoading(false);
    }
  }

  // Calculate remaining reservation time
  function getRemainingSeconds(reservation) {
    if (!reservation.expiresAt) return null;

    return Math.max(
      0,
      Math.ceil(
        (new Date(reservation.expiresAt).getTime() - now) / 1000
      )
    );
  }

  // Dashboard statistics
  const freeCount = slots.filter(
    (slot) => slot.status === "free"
  ).length;

  const reservedCount = reservations.filter(
    (item) => item.status === "reserved"
  ).length;

  const occupiedCount = slots.length - freeCount;

  // Search and filter parking slots
  const filteredSlots = useMemo(() => {
    return slots.filter((slot) => {
      const slotName = String(
        slot.slotNumber || slot._id || ""
      );

      const matchesSearch = slotName
        .toLowerCase()
        .includes(search.trim().toLowerCase());

      const matchesStatus =
        slotFilter === "all" ||
        (slotFilter === "free"
          ? slot.status === "free"
          : slot.status !== "free");

      return matchesSearch && matchesStatus;
    });
  }, [slots, search, slotFilter]);

  return (
    <main className="page">

      {/* Header */}
      <header className="topbar">
        <div>
          <p className="eyebrow">SMART PARKING SYSTEM</p>
          <h1>Smart Parking Finder</h1>
          <p className="subtitle">
            Find a slot, reserve it, and park without waiting.
          </p>
        </div>

        <button
          className="refresh-button"
          onClick={handleRefresh}
          disabled={refreshing}
        >
          {refreshing ? "Refreshing..." : "↻ Refresh"}
        </button>
      </header>

      {/* Statistics */}
      <section className="stats">
        <div className="stat-card">
          <span>Available slots</span>
          <strong>{freeCount}</strong>
        </div>

        <div className="stat-card">
          <span>Reserved by you</span>
          <strong>{reservedCount}</strong>
        </div>

        <div className="stat-card">
          <span>Unavailable slots</span>
          <strong>{occupiedCount}</strong>
        </div>
      </section>

      {/* Messages */}
      {message && (
        <p className="notice success" role="status">
          {message}
        </p>
      )}

      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}

      {/* Parking section */}
      <section className="section-heading">
        <div>
          <p className="eyebrow">LIVE AVAILABILITY</p>
          <h2>Choose your parking slot</h2>
        </div>

        <label className="driver-field">
          Driver ID
          <input
            value={driverId}
            onChange={(event) => setDriverId(event.target.value)}
          />
        </label>
      </section>

      {/* Search and filters */}
      <section className="slot-tools">
        <input
          aria-label="Search parking slots"
          placeholder="Search slot (example: P1)"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />

        <select
          aria-label="Filter slots by availability"
          value={slotFilter}
          onChange={(event) => setSlotFilter(event.target.value)}
        >
          <option value="all">All slots</option>
          <option value="free">Available</option>
          <option value="occupied">Unavailable</option>
        </select>
      </section>

      {/* Parking slots */}
      <section className="slot-grid">
        {filteredSlots.map((slot) => {
          const isFree = slot.status === "free";

          return (
            <article
              className={`slot-card ${
                isFree ? "free" : "unavailable"
              }`}
              key={slot._id}
            >
              <div className="slot-icon">P</div>

              <h3>{slot.slotNumber || "Parking slot"}</h3>

              <span
                className={`status ${
                  isFree ? "status-free" : "status-busy"
                }`}
              >
                {isFree ? "Available" : "Unavailable"}
              </span>

              <button
                className="reserve-button"
                disabled={!isFree || loading}
                onClick={() =>
                  performAction("/reserve", "POST", {
                    slotId: slot._id
                  })
                }
              >
                {isFree ? "Reserve slot" : "Not available"}
              </button>
            </article>
          );
        })}

        {filteredSlots.length === 0 && (
          <p className="empty">
            {slots.length === 0
              ? "No slots found. Check the backend and refresh."
              : "No slots match your search."}
          </p>
        )}
      </section>

      {/* Reservations */}
      <section className="reservation-section">
        <p className="eyebrow">YOUR BOOKINGS</p>
        <h2>Active reservations</h2>

        {reservations.length === 0 ? (
          <p className="empty">
            You don't have any active reservations.
          </p>
        ) : (
          <div className="reservation-list">
            {reservations.map((reservation) => {
              const remaining = getRemainingSeconds(reservation);

              const slotName =
                reservation.slotId?.slotNumber || "Parking slot";

              return (
                <article
                  className="reservation-card"
                  key={reservation._id}
                >
                  <div>
                    <h3>{slotName}</h3>

                    <p className="reservation-status">
                      {reservation.status === "reserved"
                        ? "Waiting for check-in"
                        : "Checked in"}
                    </p>

                    {reservation.status === "reserved" && (
                      <p className="countdown">
                        {remaining > 0
                          ? `Check in within ${Math.floor(
                              remaining / 60
                            )}m ${remaining % 60}s`
                          : "Reservation is expiring..."}
                      </p>
                    )}
                  </div>

                  <div className="reservation-actions">
                    {reservation.status === "reserved" ? (
                      <>
                        <button
                          className="primary-button"
                          disabled={loading || remaining === 0}
                          onClick={() =>
                            performAction(
                              `/check-in/${reservation._id}`,
                              "PATCH"
                            )
                          }
                        >
                          Check in
                        </button>

                        <button
                          className="secondary-button"
                          disabled={loading}
                          onClick={() =>
                            performAction(
                              `/cancel/${reservation._id}`,
                              "PATCH"
                            )
                          }
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        className="primary-button"
                        disabled={loading}
                        onClick={() =>
                          performAction(
                            `/checkout/${reservation._id}`,
                            "PATCH"
                          )
                        }
                      >
                        Checkout
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Booking history and notifications */}
      <section className="extra-grid">

        <article className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">PAST ACTIVITY</p>
              <h2>Booking history</h2>
            </div>

            <button
              className="secondary-button"
              onClick={() =>
                setShowHistory((value) => !value)
              }
            >
              {showHistory ? "Hide history" : "View history"}
            </button>
          </div>

          {showHistory && (
            history.length === 0 ? (
              <p className="empty">
                No booking history yet.
              </p>
            ) : (
              <div className="history-list">
                {history.map((item) => (
                  <div
                    className="history-item"
                    key={item._id}
                  >
                    <div>
                      <strong>
                        {item.slotId?.slotNumber || "Parking slot"}
                      </strong>

                      <small>
                        {item.reservedAt
                          ? new Date(item.reservedAt).toLocaleString()
                          : "Date unavailable"}
                      </small>
                    </div>

                    <span
                      className={`history-status ${item.status}`}
                    >
                      {item.status}
                    </span>
                  </div>
                ))}
              </div>
            )
          )}
        </article>

        <article className="panel">
          <p className="eyebrow">RECENT UPDATES</p>
          <h2>Notifications</h2>

          {notifications.length === 0 ? (
            <p className="empty">
              Your booking updates will appear here.
            </p>
          ) : (
            <ul className="notification-list">
              {notifications.map((item, index) => (
                <li key={`${item}-${index}`}>
                  {item}
                </li>
              ))}
            </ul>
          )}
        </article>

      </section>

      {/* Admin dashboard */}
      <section className="admin-section">
        <p className="eyebrow">PARKING OPERATIONS</p>
        <h2>Admin dashboard overview</h2>

        <p className="admin-note">
          Read-only summary of all parking slots and reservations.
        </p>

        {admin ? (
          <div className="admin-grid">
            <div className="stat-card">
              <span>Total slots</span>
              <strong>{admin.totalSlots}</strong>
            </div>

            <div className="stat-card">
              <span>Available</span>
              <strong>{admin.freeSlots}</strong>
            </div>

            <div className="stat-card">
              <span>Unavailable</span>
              <strong>{admin.unavailableSlots}</strong>
            </div>

            <div className="stat-card">
              <span>Active bookings</span>
              <strong>{admin.activeReservations}</strong>
            </div>

            <div className="stat-card">
              <span>Completed bookings</span>
              <strong>{admin.completedReservations}</strong>
            </div>

            <div className="stat-card">
              <span>Total bookings</span>
              <strong>{admin.totalReservations}</strong>
            </div>
          </div>
        ) : (
          <p className="empty">
            Admin summary is not available.
          </p>
        )}
      </section>

      <footer>
        Parking availability and dashboard data refresh automatically every 2 seconds.
      </footer>

    </main>
  );
}

export default App;
