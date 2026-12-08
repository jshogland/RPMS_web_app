# Rangeland Explorer

A browser-only Leaflet app for viewing Forest Service rangeland allotments with USGS 3DEP percent slope and USFS tree canopy cover imagery.

## Run

Open `index.html` from a local web server (for example, `python -m http.server 8000`) and visit `http://localhost:8000`. The app loads Leaflet and Esri Leaflet from public CDNs and requests data directly from the public ArcGIS services.

## Use

1. Click an allotment polygon on the Esri street map.
2. Open the map's Layers control and choose from ten raster color ramps and opacity settings in its Raster display section.
3. Choose **Explore selected allotment** to request slope and TCC imagery clipped to the selected polygon. All available allotment attributes appear below the map.

Use the collapsible Legend control at the bottom-left of the map to see enabled layers and their current raster styles. The selected-area figures expand when **Explore selected allotment** is clicked.
The selected allotment's full-detail boundary is outlined on the map and both clipped raster figures.
The progress bar tracks completion of the two clipped raster image downloads and reports any failed request.
The app applies the 3DEP `Slope` raster function in percent-rise mode, then applies the selected color ramp. It uses the service-provided `NLCDTCC_noBkgrd` raster function for tree canopy cover.
The slope ramp is scaled from 0 to 60 percent; the TCC ramp is scaled from 0 to 90 percent.
