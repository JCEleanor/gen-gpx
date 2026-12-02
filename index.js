let jsonData = null;

// DOM elements
const yamapLinkInput = document.getElementById("yamapLink");
const convertBtn = document.getElementById("convertBtn");
const statusDiv = document.getElementById("status");
const previewDiv = document.getElementById("preview");

// Extract activity ID from YAMAP URL
function extractActivityId(url) {
  const match = url.match(/yamap\.com\/activities\/(\d+)/);
  return match ? match[1] : null;
}

// Validate YAMAP URL
function validateYamapUrl(url) {
  if (!url) return false;

  const activityId = extractActivityId(url);
  if (!activityId) {
    showStatus(
      "Invalid YAMAP URL. Please use format: https://yamap.com/activities/39755763",
      "error"
    );
    return false;
  }

  return activityId;
}

// Fetch activity data from YAMAP API
async function fetchActivityData(activityId) {
  const apiUrl = `https://api.yamap.com/v4/activities/${activityId}/activity_regularized_track`;

  try {
    const response = await fetch(apiUrl);

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    return data;
  } catch (error) {
    throw new Error(`Failed to fetch activity data: ${error.message}`);
  }
}

// Handle YAMAP link input
async function handleYamapLink() {
  const url = yamapLinkInput.value.trim();

  if (!url) {
    showStatus("Please enter a YAMAP activity link", "error");
    return;
  }

  const activityId = validateYamapUrl(url);
  if (!activityId) return;

  showStatus("Fetching activity data...", "success");
  convertBtn.disabled = true;

  try {
    const response = await fetchActivityData(activityId);

    // Extract points from the nested structure
    if (
      !response.activity_regularized_track ||
      !response.activity_regularized_track.points
    ) {
      throw new Error(
        "Invalid response format - missing activity_regularized_track.points"
      );
    }

    jsonData = response.activity_regularized_track.points;

    if (!Array.isArray(jsonData)) {
      throw new Error("Invalid response format - points should be an array");
    }

    if (jsonData.length === 0) {
      throw new Error("No trackpoints found in activity");
    }

    // Validate data structure
    const firstPoint = jsonData[0];
    if (!firstPoint.coord || !firstPoint.pass_at) {
      throw new Error('Trackpoints must have "coord" and "pass_at" properties');
    }

    showStatus(
      `Successfully loaded ${jsonData.length} trackpoints from activity ${activityId}`,
      "success"
    );
    convertBtn.disabled = false;

    // Show preview
    showPreview();
  } catch (error) {
    showStatus(`Error: ${error.message}`, "error");
    jsonData = null;
    convertBtn.disabled = true;
  }
}

// Handle input events
yamapLinkInput.addEventListener("input", () => {
  const url = yamapLinkInput.value.trim();
  if (url && validateYamapUrl(url)) {
    convertBtn.disabled = false;
  } else {
    convertBtn.disabled = true;
  }
});

yamapLinkInput.addEventListener("keypress", (e) => {
  if (e.key === "Enter") {
    handleYamapLink();
  }
});

function showStatus(message, type) {
  statusDiv.innerHTML = `<div class="status ${type}">${message}</div>`;
}

function showPreview() {
  const samplePoints = jsonData.slice(0, 3);
  const previewText =
    `Sample trackpoints (showing first 3 of ${jsonData.length}):\n\n` +
    JSON.stringify(samplePoints, null, 2);

  previewDiv.innerHTML = `
    <div class="preview">
      <h3>Data Preview</h3>
      <div class="preview-content">${previewText}</div>
    </div>
  `;
}

convertBtn.addEventListener("click", () => {
  if (jsonData) {
    convertToGPX();
  } else {
    handleYamapLink();
  }
});

function convertToGPX() {
  if (!jsonData) return;

  const trackName = document.getElementById("trackName").value || "GPS Track";
  const trackDesc = document.getElementById("trackDesc").value || "";

  try {
    const gpxContent = generateGPX(jsonData, trackName, trackDesc);
    downloadGPX(gpxContent, trackName);
    showStatus("GPX file generated and downloaded successfully!", "success");
  } catch (error) {
    showStatus(`Error generating GPX: ${error.message}`, "error");
  }
}

function generateGPX(data, name, description) {
  const header = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="YAMAP to GPX Converter" 
     xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd"
     xmlns="http://www.topografix.com/GPX/1/1" 
     xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <metadata>
    <name>${escapeXml(name)}</name>
    <desc>${escapeXml(description)}</desc>
    <time>${new Date().toISOString()}</time>
  </metadata>
  <trk>
    <name>${escapeXml(name)}</name>
    <desc>${escapeXml(description)}</desc>
    <trkseg>`;

  const trackpoints = data
    .map((point) => {
      const [lon, lat] = point.coord;
      const timestamp = new Date(point.pass_at * 1000).toISOString();
      const elevation = point.altitude || 0;

      let trkpt = `      <trkpt lat="${lat.toFixed(7)}" lon="${lon.toFixed(7)}">
        <ele>${elevation.toFixed(2)}</ele>
        <time>${timestamp}</time>`;

      // Add extensions for additional data if available
      if (point.horizontal_speed !== null || point.vertical_speed !== null) {
        trkpt += `
        <extensions>`;
        if (point.horizontal_speed !== null) {
          trkpt += `
          <speed>${point.horizontal_speed}</speed>`;
        }
        if (point.vertical_speed !== null) {
          trkpt += `
          <vspeed>${point.vertical_speed}</vspeed>`;
        }
        trkpt += `
        </extensions>`;
      }

      trkpt += `
      </trkpt>`;
      return trkpt;
    })
    .join("\n");

  const footer = `
    </trkseg>
  </trk>
</gpx>`;

  return header + "\n" + trackpoints + footer;
}

function escapeXml(text) {
  if (!text) return "";
  return text.replace(/[<>&'"]/g, function (c) {
    switch (c) {
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "&":
        return "&amp;";
      case "'":
        return "&apos;";
      case '"':
        return "&quot;";
    }
  });
}

function downloadGPX(content, filename) {
  const blob = new Blob([content], { type: "application/gpx+xml" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filename.replace(/[^a-z0-9]/gi, "_")}.gpx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
