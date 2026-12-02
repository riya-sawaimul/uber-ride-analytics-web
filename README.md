# Uber Ride Analytics — Interactive Web Dashboard Project

A modular HTML, CSS, and JavaScript interactive analytics dashboard for 2024 Delhi NCR ride-booking data (`150,000` baseline records), ready to open and run directly in **VS Code**.

## Project Structure

```text
uber_ride_analytics_web/
├── index.html          # Main application layout and tab containers
├── css/
│   └── styles.css      # Dark & light theme CSS variables, tooltips & scrollbars
├── js/
│   ├── data.js         # 2024 Delhi NCR baseline constants & exact-marginal cohort builder
│   ├── analytics.js    # Filtering, KPI metrics, and multi-dimensional aggregations
│   ├── charts.js       # Interactive SVG & Canvas visualizations
│   ├── csv.js          # Client-side CSV upload parser & filtered CSV export
│   └── app.js          # State management, UI rendering, theme toggle & events
└── README.md
```

## How to Run in VS Code

1. Open **VS Code** and go to **File → Open Folder...** → select `uber_ride_analytics_web`.
2. **Option A (Live Server)**: Install the **Live Server** extension, right-click `index.html`, and select **Open with Live Server**.
3. **Option B (Python HTTP Server)**: Open the VS Code terminal (`Ctrl+` `) and run:
   ```powershell
   python -m http.server 8000
   ```
   Then visit `http://localhost:8000` in your browser.
4. *(Optional)* Click **Load CSV** in the top bar to explore any custom ride-booking CSV file, or toggle between **Light Theme** and **Dark Theme** from the header.
