(function () {
  "use strict";

  const SERVICES = {
    allotments: "https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_RangeManagement_01/MapServer/0",
    slope: "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer",
    tcc: "https://imagery.geoplatform.gov/iipp/rest/services/Vegetation/USFS_EDW_NLCD_TCC_CONUS/ImageServer"
  };
  const SLOPE_RENDER_FUNCTION = {
    rasterFunction: "Slope",
    rasterFunctionArguments: {
      SlopeType: 1,
      ZFactor: 1,
      Method: 0,
      Raster: "$$"
    }
  };
  const TCC_RENDER_FUNCTION = { rasterFunction: "NLCDTCC_noBkgrd" };
  const RASTER_RANGES = {
    slope: { min: 0, max: 60 },
    tcc: { min: 0, max: 90 }
  };

  const COLOR_RAMPS = {
    "Terrain": "Elevation",
    "Vegetation": "NDVI",
    "Enhanced vegetation": "NDVI2",
    "Aspect": "Aspect",
    "Grayscale": "Gray",
    "Random": "Random",
    "Temperature": "Temperature",
    "Precipitation": "Precipitation",
    "Slope": "Slope",
    "Hillshade": "Hillshade"
  };
  const RAMP_GRADIENTS = {
    Elevation: "linear-gradient(90deg, #365f80, #78a982, #e2d080, #98563b)",
    NDVI: "linear-gradient(90deg, #a50026, #fdae61, #ffffbf, #a6d96a, #006837)",
    NDVI2: "linear-gradient(90deg, #762a83, #af8dc3, #f7f7f7, #7fbf7b, #1b7837)",
    Aspect: "linear-gradient(90deg, #e41a1c, #ff7f00, #ffff33, #4daf4a, #377eb8, #984ea3)",
    Gray: "linear-gradient(90deg, #222, #fff)",
    Random: "linear-gradient(90deg, #e41a1c, #377eb8, #4daf4a, #984ea3, #ff7f00)",
    Temperature: "linear-gradient(90deg, #313695, #74add1, #ffffbf, #f46d43, #a50026)",
    Precipitation: "linear-gradient(90deg, #fff, #9ecae1, #3182bd, #08306b)",
    Slope: "linear-gradient(90deg, #777, #f5df65, #a84632)",
    Hillshade: "linear-gradient(90deg, #fff, #777, #222)"
  };

  const statusElement = document.getElementById("appStatus");
  const exploreButton = document.getElementById("exploreBtn");
  const resultsSection = document.getElementById("resultsSection");
  const downloadProgress = document.getElementById("downloadProgress");
  const downloadProgressBar = document.getElementById("downloadProgressBar");
  const downloadProgressLabel = document.getElementById("downloadProgressLabel");
  const downloadProgressPercent = document.getElementById("downloadProgressPercent");
  const selectedName = document.getElementById("selectedName");
  const attributeTable = document.getElementById("attributeTable");

  const map = L.map("map", { preferCanvas: true }).setView([39.5, -98.35], 4);
  const streetMap = L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
    {
      attribution: "Tiles &copy; Esri — Sources: Esri, HERE, Garmin, USGS, EPA, NPS",
      maxZoom: 19
    }
  ).addTo(map);

  const slopeLayer = L.esri.imageMapLayer({
    url: SERVICES.slope,
    opacity: 0.6
  });
  const tccLayer = L.esri.imageMapLayer({
    url: SERVICES.tcc,
    opacity: 0.6
  });

  const allotmentLayer = L.esri.featureLayer({
    url: SERVICES.allotments,
    simplifyFactor: 0.35,
    precision: 5,
    style: function () {
      return {
        color: "#426c50",
        weight: 1,
        opacity: 0.85,
        fillColor: "#89ad86",
        fillOpacity: 0.17
      };
    }
  }).addTo(map);

  const layerControl = L.control.layers(
    { "Esri street map": streetMap },
    {
      "Rangeland allotments": allotmentLayer,
      "Percent slope": slopeLayer,
      "Tree canopy cover": tccLayer
    },
    { collapsed: true }
  ).addTo(map);

  const previewOptions = {
    zoomControl: false,
    attributionControl: false,
    scrollWheelZoom: false,
    dragging: false
  };
  const slopePreview = L.map("slopePreview", previewOptions);
  const tccPreview = L.map("tccPreview", previewOptions);
  [slopePreview, tccPreview].forEach(function (preview) {
    preview.createPane("selectedBoundary");
    preview.getPane("selectedBoundary").style.zIndex = "650";
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 19 }
    ).addTo(preview);
  });

  let selectedFeature = null;
  let selectedDetailedFeature = null;
  let selectedObjectId = null;
  let selectionRequestId = 0;
  let selectedMapBoundary = null;
  let slopePreviewOverlay = null;
  let tccPreviewOverlay = null;
  let slopePreviewBoundary = null;
  let tccPreviewBoundary = null;
  let legendItems = null;

  function setStatus(message, isError) {
    statusElement.textContent = message;
    statusElement.classList.toggle("error", Boolean(isError));
  }

  function updateMapLegend() {
    if (!legendItems) return;
    legendItems.textContent = "";
    let itemCount = 0;

    function addItem(title, detail, symbolClass, gradient, opacity) {
      const item = document.createElement("div");
      item.className = "map-legend-item";
      const symbol = document.createElement("span");
      symbol.className = "map-legend-symbol " + symbolClass;
      if (gradient) {
        symbol.style.background = gradient;
        symbol.style.opacity = String(opacity);
      }
      const copy = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = title;
      const description = document.createElement("small");
      description.textContent = detail;
      copy.appendChild(name);
      copy.appendChild(description);
      item.appendChild(symbol);
      item.appendChild(copy);
      legendItems.appendChild(item);
      itemCount += 1;
    }

    function rampDetail(selectId, opacityId, valueRange) {
      const ramp = document.getElementById(selectId);
      const opacity = document.getElementById(opacityId);
      const rampLabel = ramp && ramp.selectedOptions.length
        ? ramp.selectedOptions[0].textContent
        : "Default";
      const opacityValue = opacity ? Math.round(Number(opacity.value) * 100) : 60;
      return {
        text: rampLabel + " ramp · " + valueRange + " · " + opacityValue + "% opacity",
        opacity: opacityValue / 100,
        gradient: ramp ? RAMP_GRADIENTS[ramp.value] : null
      };
    }

    if (map.hasLayer(streetMap)) {
      addItem("Esri street map", "Basemap", "legend-symbol-streets");
    }
    if (map.hasLayer(allotmentLayer)) {
      addItem("Rangeland allotments", "Selected polygon boundaries", "legend-symbol-allotments");
    }
    if (map.hasLayer(slopeLayer)) {
      const slopeStyle = rampDetail("slopeRamp", "slopeOpacity", "0–60%");
      addItem("Percent slope", slopeStyle.text, "legend-symbol-raster", slopeStyle.gradient, slopeStyle.opacity);
    }
    if (map.hasLayer(tccLayer)) {
      const tccStyle = rampDetail("tccRamp", "tccOpacity", "0–90%");
      addItem("Tree canopy cover", tccStyle.text, "legend-symbol-raster", tccStyle.gradient, tccStyle.opacity);
    }
    if (itemCount === 0) {
      const empty = document.createElement("p");
      empty.className = "map-legend-empty";
      empty.textContent = "No layers are currently visible.";
      legendItems.appendChild(empty);
    }
  }

  function createMapLegend() {
    const control = L.control({ position: "bottomleft" });
    control.onAdd = function () {
      const container = L.DomUtil.create("div", "map-legend");
      const panel = document.createElement("div");
      panel.className = "map-legend-panel";
      panel.hidden = true;
      legendItems = document.createElement("div");
      legendItems.className = "map-legend-items";
      panel.appendChild(legendItems);

      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "map-legend-toggle";
      toggle.setAttribute("aria-expanded", "false");
      toggle.innerHTML = '<span>Legend</span><span class="map-legend-chevron" aria-hidden="true">⌃</span>';
      toggle.addEventListener("click", function () {
        panel.hidden = !panel.hidden;
        toggle.setAttribute("aria-expanded", String(!panel.hidden));
      });

      container.appendChild(panel);
      container.appendChild(toggle);
      L.DomEvent.disableClickPropagation(container);
      L.DomEvent.disableScrollPropagation(container);
      return container;
    };
    control.addTo(map);
    map.on("overlayadd overlayremove baselayerchange", updateMapLegend);
    updateMapLegend();
  }

  function humanizeFieldName(name) {
    return String(name)
      .replace(/_/g, " ")
      .replace(/\b[a-z]/g, function (letter) { return letter.toUpperCase(); });
  }

  function showAttributes(properties) {
    const body = document.createElement("tbody");
    const omitted = new Set(["shape", "geometry"]);
    Object.keys(properties || {}).forEach(function (key) {
      if (omitted.has(key.toLowerCase())) return;
      const row = document.createElement("tr");
      const label = document.createElement("td");
      const value = document.createElement("td");
      label.textContent = humanizeFieldName(key);
      value.textContent = properties[key] === null || properties[key] === undefined || properties[key] === ""
        ? "—"
        : String(properties[key]);
      row.appendChild(label);
      row.appendChild(value);
      body.appendChild(row);
    });

    if (!body.children.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 2;
      cell.className = "empty-state";
      cell.textContent = "No attributes were returned for this allotment.";
      row.appendChild(cell);
      body.appendChild(row);
    }

    attributeTable.replaceChild(body, attributeTable.tBodies[0]);
  }

  function featureObjectId(feature) {
    const properties = feature && feature.properties ? feature.properties : {};
    const key = Object.keys(properties).find(function (name) {
      return name.toLowerCase() === "objectid" || name.toLowerCase() === "object_id";
    });
    return key ? properties[key] : null;
  }

  allotmentLayer.on("click", function (event) {
    const requestId = ++selectionRequestId;
    if (selectedObjectId !== null) {
      allotmentLayer.resetFeatureStyle(selectedObjectId);
    }
    if (selectedMapBoundary) {
      map.removeLayer(selectedMapBoundary);
      selectedMapBoundary = null;
    }
    selectedFeature = event.layer.feature;
    selectedDetailedFeature = null;
    selectedObjectId = featureObjectId(selectedFeature);
    if (selectedObjectId !== null) {
      allotmentLayer.setFeatureStyle(selectedObjectId, {
        color: "#173d2b",
        weight: 3,
        opacity: 1,
        fillColor: "#70a178",
        fillOpacity: 0.34
      });
    }

    const properties = selectedFeature.properties || {};
    selectedName.textContent = properties.allot_name || "Selected allotment";
    resultsSection.hidden = true;
    downloadProgress.hidden = true;
    exploreButton.disabled = true;
    showAttributes(properties);

    const objectId = Number(selectedObjectId);
    if (selectedObjectId === null || !Number.isSafeInteger(objectId)) {
      setStatus("The selected allotment has no valid object ID; its detailed boundary could not be loaded.", true);
      return;
    }

    setStatus("Loading the detailed allotment boundary…", false);
    L.esri.query({ url: SERVICES.allotments })
      .where("objectid = " + objectId)
      .fields(["*"])
      .returnGeometry(true)
      .run(function (error, featureCollection) {
        if (requestId !== selectionRequestId) return;
        if (error) {
          setStatus("The detailed allotment boundary could not be loaded. Select the polygon again to retry.", true);
          return;
        }

        const detailedFeature = featureCollection && featureCollection.features
          ? featureCollection.features[0]
          : null;
        if (!detailedFeature || !detailedFeature.geometry) {
          setStatus("The allotment service returned no detailed polygon geometry.", true);
          return;
        }

        selectedDetailedFeature = detailedFeature;
        selectedMapBoundary = createBoundaryOverlay(detailedFeature, "overlayPane").addTo(map);
        exploreButton.disabled = false;
        setStatus("Detailed boundary loaded. Click Explore to view its clipped raster surfaces.", false);
      });
  });

  function createStyleControl() {
    const container = document.createElement("div");
    container.className = "raster-style-control";
    container.innerHTML =
      '<h3>Raster display</h3>' +
      '<label for="slopeRamp">Percent slope color ramp<select id="slopeRamp"></select></label>' +
      '<label for="slopeOpacity">Percent slope opacity <span id="slopeOpacityValue" class="control-value">60%</span>' +
      '<input id="slopeOpacity" type="range" min="0" max="1" step="0.05" value="0.6"></label>' +
      '<label for="tccRamp">TCC color ramp<select id="tccRamp"></select></label>' +
      '<label for="tccOpacity">TCC opacity <span id="tccOpacityValue" class="control-value">60%</span>' +
      '<input id="tccOpacity" type="range" min="0" max="1" step="0.05" value="0.6"></label>';

    Object.keys(COLOR_RAMPS).forEach(function (rampLabel) {
      ["slopeRamp", "tccRamp"].forEach(function (selectId) {
        const option = document.createElement("option");
        option.value = COLOR_RAMPS[rampLabel];
        option.textContent = rampLabel;
        container.querySelector("#" + selectId).appendChild(option);
      });
    });

    L.DomEvent.disableClickPropagation(container);
    L.DomEvent.disableScrollPropagation(container);

    container.querySelector("#slopeOpacity").addEventListener("input", function (event) {
      slopeLayer.setOpacity(Number(event.target.value));
      container.querySelector("#slopeOpacityValue").textContent =
        Math.round(Number(event.target.value) * 100) + "%";
      updateMapLegend();
    });
    container.querySelector("#tccOpacity").addEventListener("input", function (event) {
      tccLayer.setOpacity(Number(event.target.value));
      container.querySelector("#tccOpacityValue").textContent =
        Math.round(Number(event.target.value) * 100) + "%";
      updateMapLegend();
    });
    container.querySelector("#slopeRamp").addEventListener("change", function (event) {
      applyColorRamp(slopeLayer, event.target.value, SLOPE_RENDER_FUNCTION, RASTER_RANGES.slope);
      updateMapLegend();
    });
    container.querySelector("#tccRamp").addEventListener("change", function (event) {
      applyColorRamp(tccLayer, event.target.value, TCC_RENDER_FUNCTION, RASTER_RANGES.tcc);
      updateMapLegend();
    });
    container.querySelector("#tccRamp").value = "NDVI";
    applyColorRamp(slopeLayer, container.querySelector("#slopeRamp").value, SLOPE_RENDER_FUNCTION, RASTER_RANGES.slope);
    applyColorRamp(tccLayer, container.querySelector("#tccRamp").value, TCC_RENDER_FUNCTION, RASTER_RANGES.tcc);

    const layerList = layerControl.getContainer().querySelector(".leaflet-control-layers-list");
    layerList.appendChild(container);
  }

  function createColorRampRule(rampName, sourceFunction, valueRange) {
    return {
      rasterFunction: "Colormap",
      rasterFunctionArguments: {
        ColormapName: rampName,
        Raster: {
          rasterFunction: "Stretch",
          rasterFunctionArguments: {
            StretchType: 3,
            Min: valueRange.min,
            Max: valueRange.max,
            Gamma: [1],
            Raster: sourceFunction
          }
        }
      }
    };
  }

  function applyColorRamp(layer, rampName, sourceFunction, valueRange) {
    layer.setRenderingRule(createColorRampRule(rampName, sourceFunction, valueRange));
  }

  function geometryForImageService(feature) {
    const geometry = feature && feature.geometry;
    if (!geometry) throw new Error("The selected allotment did not include polygon geometry.");

    let rings;
    if (geometry.type === "Polygon") {
      rings = geometry.coordinates;
    } else if (geometry.type === "MultiPolygon") {
      rings = geometry.coordinates.reduce(function (allRings, polygon) {
        return allRings.concat(polygon);
      }, []);
    } else {
      throw new Error("The selected allotment geometry is not a polygon.");
    }

    return {
      rings: rings.map(function (ring) {
        return ring.slice().reverse();
      }),
      spatialReference: { wkid: 4326 }
    };
  }

  function imageRequestUrl(serviceUrl, bounds, geometry, sourceFunction, rampName, valueRange) {
    const west = bounds.getWest();
    const south = bounds.getSouth();
    const east = bounds.getEast();
    const north = bounds.getNorth();
    const aspectRatio = Math.max(0.5, Math.min(2, (east - west) / Math.max(north - south, 0.00001)));
    const width = Math.round(Math.min(1400, Math.max(600, 900 * aspectRatio)));
    const height = Math.round(Math.min(1000, Math.max(500, width / aspectRatio)));
    const params = new URLSearchParams({
      bbox: [west, south, east, north].join(","),
      bboxSR: "4326",
      imageSR: "4326",
      size: width + "," + height,
      format: "png32",
      transparent: "true",
      geometry: JSON.stringify(geometry),
      geometryType: "esriGeometryPolygon",
      geometrySR: "4326",
      f: "image"
    });

    params.set("renderingRule", JSON.stringify(
      createColorRampRule(rampName, sourceFunction, valueRange)
    ));
    return serviceUrl + "/exportImage?" + params.toString();
  }

  function addPreviewOverlay(preview, oldOverlay, url, bounds, label, onSettled) {
    if (oldOverlay) preview.removeLayer(oldOverlay);
    const overlay = L.imageOverlay(url, bounds, { opacity: 1, crossOrigin: true });
    let settled = false;
    function settle(failed) {
      if (settled) return;
      settled = true;
      onSettled(label, failed);
    }
    overlay.on("load", function () { settle(false); });
    overlay.on("error", function () { settle(true); });
    overlay.addTo(preview);
    preview.fitBounds(bounds, { padding: [12, 12] });
    return overlay;
  }

  function createBoundaryOverlay(feature, pane) {
    const casing = L.geoJSON(feature, {
      pane: pane,
      interactive: false,
      style: { color: "#fff", weight: 5, opacity: 0.95, fillOpacity: 0 }
    });
    const outline = L.geoJSON(feature, {
      pane: pane,
      interactive: false,
      style: { color: "#234a37", weight: 2, opacity: 1, dashArray: "6 4", fillOpacity: 0 }
    });
    return L.layerGroup([casing, outline]);
  }

  function addPreviewBoundary(preview, oldBoundary, feature) {
    if (oldBoundary) preview.removeLayer(oldBoundary);
    return createBoundaryOverlay(feature, "selectedBoundary").addTo(preview);
  }

  exploreButton.addEventListener("click", function () {
    if (!selectedFeature || !selectedDetailedFeature) return;

    let geometry;
    let bounds;
    try {
      geometry = geometryForImageService(selectedFeature);
      bounds = L.geoJSON(selectedDetailedFeature).getBounds();
      if (!bounds.isValid()) throw new Error("Could not determine the selected allotment extent.");
    } catch (error) {
      setStatus(error.message, true);
      return;
    }

    resultsSection.hidden = false;
    window.setTimeout(function () {
      slopePreview.invalidateSize();
      tccPreview.invalidateSize();
    }, 0);
    exploreButton.disabled = true;
    exploreButton.textContent = "Loading surfaces…";
    downloadProgress.hidden = false;
    downloadProgressBar.value = 0;
    downloadProgressLabel.textContent = "Downloading clipped raster images…";
    downloadProgressPercent.textContent = "0%";
    setStatus("Requesting percent slope and tree canopy cover clipped to the selected boundary.", false);

    const slopeUrl = imageRequestUrl(
      SERVICES.slope,
      bounds,
      geometry,
      SLOPE_RENDER_FUNCTION,
      document.getElementById("slopeRamp").value,
      RASTER_RANGES.slope
    );
    const tccUrl = imageRequestUrl(
      SERVICES.tcc,
      bounds,
      geometry,
      TCC_RENDER_FUNCTION,
      document.getElementById("tccRamp").value,
      RASTER_RANGES.tcc
    );

    let settledCount = 0;
    const failedLayers = [];
    function onRasterSettled(layerName, failed) {
      settledCount += 1;
      if (failed) failedLayers.push(layerName);

      const percent = Math.round((settledCount / 2) * 100);
      downloadProgressBar.value = percent;
      downloadProgressPercent.textContent = percent + "%";

      if (settledCount < 2) {
        downloadProgressLabel.textContent = failedLayers.length
          ? settledCount + " of 2 images finished; " + failedLayers.join(", ") + " failed."
          : settledCount + " of 2 clipped images downloaded.";
        return;
      }

      exploreButton.disabled = false;
      exploreButton.textContent = "Explore selected allotment";
      if (failedLayers.length) {
        downloadProgressLabel.textContent = "Downloads finished with errors: " + failedLayers.join(", ") + ".";
        setStatus(failedLayers.join(" and ") + " image could not be downloaded. Check the service or try again.", true);
      } else {
        downloadProgressLabel.textContent = "Both clipped raster images downloaded.";
        setStatus("Clipped raster images are ready.", false);
      }
    }

    slopePreviewOverlay = addPreviewOverlay(
      slopePreview, slopePreviewOverlay, slopeUrl, bounds, "Percent slope", onRasterSettled
    );
    tccPreviewOverlay = addPreviewOverlay(
      tccPreview, tccPreviewOverlay, tccUrl, bounds, "TCC", onRasterSettled
    );
    slopePreviewBoundary = addPreviewBoundary(slopePreview, slopePreviewBoundary, selectedDetailedFeature);
    tccPreviewBoundary = addPreviewBoundary(tccPreview, tccPreviewBoundary, selectedDetailedFeature);

    [slopePreview, tccPreview].forEach(function (preview) {
      window.setTimeout(function () { preview.invalidateSize(); }, 0);
    });
  });

  allotmentLayer.on("requesterror", function () {
    setStatus("The allotment service could not be reached. Check the service URL or network connection.", true);
  });
  slopeLayer.on("requesterror", function () {
    setStatus("The USGS 3DEP slope service could not be reached. The map can still display allotments and TCC.", true);
  });
  tccLayer.on("requesterror", function () {
    setStatus("The TCC service could not be reached. Check the service URL or network connection.", true);
  });

  createStyleControl();
  createMapLegend();
})();
