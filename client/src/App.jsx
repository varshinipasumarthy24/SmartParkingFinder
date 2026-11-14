import { useCallback, useEffect, useState } from "react";
import "./App.css";

const API = "http://localhost:5000/api";
function App() {
  const [driverId, setDriverId] = useState("driver-1");
  const [slots, setSlots] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(Date.now());

  const loadData = useCallback(async () => {
    try {
      const [slotResponse, reservationResponse] = await Promise.all([
        fetch(`${API}/slots`),
        fetch(`${API}/reservations/${encodeURIComponent(driverId)}`),
      ]);

      if (!slotResponse.ok || !reservationResponse.ok) {
        throw new Error("Could not load parking information. Check the server.");
      }

      const slotData = await slotResponse.json();
      const reservationData = await reservationResponse.json();
      setSlots(slotData);
      setReservations(reservationData);
      setError("");
    } catch (err) {
      setError(err.message || "Unable to connect to the server.");
    }
  }, [driverId]);

  useEffect(() => {
    loadData();
    const refreshTimer = setInterval(loadData, 2000);
    const clockTimer = setInterval(() => setNow(Date.now()), 250);
    return () => {
      clearInterval(refreshTimer);
      clearInterval(clockTimer);
    };
  }, [loadData]);

  async function performAction(url, method = "POST", extraData = {}) {
    setLoading(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch(`${API}${url}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ driverId, ...extraData }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Action failed");
      setMessage(result.message || "Updated successfully");
      await loadData();
    } catch (err) {
      setError(err.message || "Something went wrong");
      await loadData();
    } finally {
      setLoading(false);
    }
  }

  function getRemainingSeconds(reservation) {
    if (!reservation.expiresAt) return null;
    return Math.max(0, Math.ceil((new Date(reservation.expiresAt).getTime() - now) / 1000));
  }

  const freeCount = slots.filter((slot) => slot.status === "free").length;
  const reservedCount = reservations.filter((item) => item.status === "reserved").length;
  const occupiedCount = slots.length - freeCount;

  return (
    <main className="page">
      <header className="topbar">
        <div>
          <p className="eyebrow">SMART PARKING SYSTEM</p>
          <h1>Smart Parking Finder</h1>
          <p className="subtitle">Find a slot, reserve it, and park without waiting.</p>
        </div>
        <button className="refresh-button" onClick={loadData} disabled={loading}>
          ↻ Refresh
        </button>
      </header>

      <section className="stats">
        <div className="stat-card"><span>Available slots</span><strong>{freeCount}</strong></div>
        <div className="stat-card"><span>Reserved by you</span><strong>{reservedCount}</strong></div>
        <div className="stat-card"><span>Unavailable slots</span><strong>{occupiedCount}</strong></div>
      </section>

      {message && <p className="notice success">{message}</p>}
      {error && <p className="notice error">{error}</p>}

      <section className="section-heading">
        <div>
          <p className="eyebrow">LIVE AVAILABILITY</p>
          <h2>Choose your parking slot</h2>
        </div>
        <label className="driver-field">
          Driver ID
          <input value={driverId} onChange={(event) => setDriverId(event.target.value)} />
        </label>
      </section>

      <section className="slot-grid">
        {slots.map((slot) => {
          const isFree = slot.status === "free";
          return (
            <article className={`slot-card ${isFree ? "free" : "unavailable"}`} key={slot._id}>
              <div className="slot-icon">P</div>
              <h3>{slot.slotNumber}</h3>
              <span className={`status ${isFree ? "status-free" : "status-busy"}`}>
                {isFree ? "Available" : "Unavailable"}
              </span>
              <button
                className="reserve-button"
                disabled={!isFree || loading}
                onClick={() => performAction("/reserve", "POST", { slotId: slot._id })}
                data-slot-id={slot._id}
              >
                {isFree ? "Reserve slot" : "Not available"}
              </button>
            </article>
          );
        })}
        {slots.length === 0 && <p className="empty">No slots found. Start the backend and refresh.</p>}
      </section>

      <section className="reservation-section">
        <p className="eyebrow">YOUR BOOKINGS</p>
        <h2>My reservations</h2>
        {reservations.length === 0 ? (
          <p className="empty">You don't have any active reservations.</p>
        ) : (
          <div className="reservation-list">
            {reservations.map((reservation) => {
              const remaining = getRemainingSeconds(reservation);
              const slotName = reservation.slotId?.slotNumber || "Parking slot";
              return (
                <article className="reservation-card" key={reservation._id}>
                  <div>
                    <h3>{slotName}</h3>
                    <p className="reservation-status">
                      {reservation.status === "reserved" ? "Waiting for check-in" : "Checked in"}
                    </p>
                    {reservation.status === "reserved" && (
                      <p className="countdown">
                        {remaining > 0 ? `Check in within ${remaining} seconds` : "Reservation is expiring..."}
                      </p>
                    )}
                  </div>
                  <div className="reservation-actions">
                    {reservation.status === "reserved" ? (
                      <>
                        <button
                          className="primary-button"
                          disabled={loading || remaining === 0}
                          onClick={() => performAction(`/check-in/${reservation._id}`, "PATCH")}
                        >Check in</button>
                        <button
                          className="secondary-button"
                          disabled={loading}
                          onClick={() => performAction(`/cancel/${reservation._id}`, "PATCH")}
                        >Cancel</button>
                      </>
                    ) : (
                      <button
                        className="primary-button"
                        disabled={loading}
                        onClick={() => performAction(`/checkout/${reservation._id}`, "PATCH")}
                      >Checkout</button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
      <footer>Parking availability updates automatically every 2 seconds.</footer>
    </main>
  );
}

export default App;
