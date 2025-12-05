class MapApp {
    constructor(config) {
        this.config = {
            width: 900,
            height: 500,
            ...config
        };
        this.selected = {};
        this.worldData = null;
        
        this.setupMapConfig();
    }

    setupMapConfig() {
        const defaultDownloadUrl = this.config.downloadUrl || '/download_topojson'; 
        const defaultRegionalDownloadUrl = this.config.downloadRegionalUrl || '/download_topojson'; 

        switch (this.config.mapType) {
            case 'us':
                this.idField = 'id';
                this.nameField = 'name';
                this.className = 'state';
                this.projection = d3.geoAlbersUsa();
                this.downloadUrl = defaultDownloadUrl; 
                this.tooltipPrefix = 'State';
                break;
            case 'europe-regions':
                this.idField = 'NUTS_ID';
                this.nameField = 'NUTS_NAME';
                this.className = 'region';
                this.projection = d3.geoMercator();
                this.downloadUrl = defaultDownloadUrl; 
                this.downloadRegionalUrl = defaultRegionalDownloadUrl;
                this.tooltipPrefix = 'NUTS_ID';
                break;
            case 'china':
                this.idField = 'NAME_1';
                this.nameField = 'NAME_1';
                this.className = 'province';
                this.projection = d3.geoMercator();
                this.downloadUrl = defaultDownloadUrl;
                this.tooltipPrefix = 'Province';
                break;
            case 'europe':
                this.idField = 'CNTR_CODE';
                this.nameField = 'CNTR_CODE';
                this.className = 'country';
                this.projection = d3.geoMercator();
                this.downloadUrl = defaultDownloadUrl;
                this.tooltipPrefix = 'CNTR_CODE';
                break;
            case 'world':
            default:
                this.idField = d => d.properties.iso_a3_eh || d.properties.adm0_a3 || d.properties.sov_a3 || d.properties.gu_a3 || d.properties.iso_n3 || d.properties.name || d.id;
                this.nameField = d => d.properties.name || d.id;
                this.className = 'country';
                this.projection = d3.geoMercator();
                this.downloadUrl = defaultDownloadUrl;
                this.tooltipPrefix = 'Country';
        }
    }

    init() {
        this.svg = d3.select(this.config.svgId)
            .attr("width", this.config.width)
            .attr("height", this.config.height)
            .style("background", "#f8f9fa");

        this.path = d3.geoPath().projection(this.projection);
        this.setupZoom();

        d3.json(this.config.geojsonUrl).then(data => {
            this.worldData = data;
            this.processData();
            this.drawMap();
            this.setupControls();
            this.updateAll();
        }).catch(error => {
            console.error("Error loading GeoJSON data:", error);
            this.showErrorMessage("Error loading map data. Check console.");
        });
    }

    setupZoom() {
        this.zoom = d3.zoom()
            .scaleExtent([1, 8])
            .on("zoom", (event) => {
                this.mapGroup.attr("transform", event.transform);
            });

        this.mapGroup = this.svg.append("g");
        this.svg.call(this.zoom);
    }

    processData() {
        this.projection.fitSize([this.config.width, this.config.height], this.worldData);
        
        this.features = this.worldData.features.map(d => {
            const id = typeof this.idField === 'function' ? this.idField(d) : d.properties[this.idField] || d.id;
            const name = typeof this.nameField === 'function' ? this.nameField(d) : d.properties[this.nameField] || d.id;
            return { id, name, properties: d.properties, geojson: d };
        }).filter(f => f.id !== undefined && f.id !== null && f.id !== "");

        this.features.forEach(f => { this.selected[f.id] = true; });

        if (this.config.mapType === 'europe-regions') {
            const sortedRegions = [...this.features].sort((a, b) => {
                const countryA = a.properties.CNTR_CODE;
                const countryB = b.properties.CNTR_CODE;
                if (countryA < countryB) return -1;
                if (countryA > countryB) return 1;
                return a.name.localeCompare(b.name);
            });
            this.regionsGroupedByCountry = d3.group(sortedRegions, d => d.properties.CNTR_CODE);
        } else {
             this.features.sort((a, b) => a.name.localeCompare(b.name));
        }
    }

    drawMap() {
        this.mapGroup.selectAll("path")
            .data(this.worldData.features.filter(d => this.path(d))) 
            .join("path")
            .attr("d", this.path)
            .attr("class", this.className)
            .attr("id", d => {
                const id = typeof this.idField === 'function' ? this.idField(d) : d.properties[this.idField] || d.id;
                return id ? `${this.className}-${id.replace(/\s+/g, '-')}` : null;
            })
            .on("mouseover", (event, d) => this.showTooltip(event, d))
            .on("mousemove", (event) => this.moveTooltip(event))
            .on("mouseout", () => this.hideTooltip())
            .on("click", (event, d) => this.handleMapClick(d));
    }

    handleMapClick(d) {
        const id = typeof this.idField === 'function' ? this.idField(d) : d.properties[this.idField] || d.id;
        if (!id) return;
        this.selected[id] = !this.selected[id];
        this.updateAll();
    }
    
    setupControls() {
        d3.select("#select-all-btn").on("click", () => {
            const allSelected = Object.values(this.selected).every(v => v);
            const newState = !allSelected;
            for (const id in this.selected) {
                this.selected[id] = newState;
            }
            this.updateAll();
        });

        const primaryBtn = d3.select("#download-btn");
        if (primaryBtn.size() > 0) {
            primaryBtn.on("click", (event) => this.handleDownload(this.downloadUrl, d3.select(event.currentTarget)));
        }

        if (this.config.mapType === 'europe-regions') {
             const countryBtn = d3.select("#download-country-btn");
             const regionalBtn = d3.select("#download-regional-btn");
             countryBtn.on("click", (event) => this.handleDownload(this.downloadUrl, d3.select(event.currentTarget))); 
             regionalBtn.on("click", (event) => this.handleDownload(this.downloadRegionalUrl, d3.select(event.currentTarget)));
        }
    }

    updateAll() {
        this.updateMap();
        this.updateTable();
        this.updateSelectAllButton();
    }

    updateMap() {
        this.mapGroup.selectAll("path")
            .classed("deselected", d => {
                const id = typeof this.idField === 'function' ? this.idField(d) : d.properties[this.idField] || d.id;
                return !this.selected[id];
            });
    }

    updateTable() {
        const tbody = d3.select(this.config.tableId + " tbody");
        tbody.selectAll("tr").remove();

        if (this.config.mapType === 'europe-regions') {
            this.buildEuropeRegionsTable(tbody);
        } else {
            this.buildSimpleTable(tbody);
        }
    }

    buildSimpleTable(tbody) {
        const rows = tbody.selectAll("tr")
            .data(this.features)
            .join("tr")
            .attr("id", d => "row-" + d.id.replace(/\s+/g, '-'))
            .classed("selected", d => this.selected[d.id]);

        rows.append("td")
            .append("input")
            .attr("type", "checkbox")
            .property("checked", d => this.selected[d.id])
            .on("change", (event, d) => {
                this.selected[d.id] = event.target.checked;
                this.updateAll();
            });

        rows.append("td").text(d => d.name);
    }
    
    buildEuropeRegionsTable(tbody) {
        Array.from(this.regionsGroupedByCountry.keys()).sort().forEach(countryCode => {
            const countryRegions = this.regionsGroupedByCountry.get(countryCode);
            const allCountrySelected = countryRegions.every(region => this.selected[region.id]);
            const someCountrySelected = countryRegions.some(region => this.selected[region.id]);

            const countryRow = tbody.append("tr")
                .attr("class", "country-group-row");

            countryRow.append("td")
                .attr("colspan", 1)
                .append("input")
                .attr("type", "checkbox")
                .attr("id", `country-${countryCode}-checkbox`)
                .property("checked", allCountrySelected)
                .property("indeterminate", !allCountrySelected && someCountrySelected)
                .on("change", (event) => {
                    const checked = event.target.checked;
                    countryRegions.forEach(region => {
                        this.selected[region.id] = checked;
                    });
                    this.updateAll();
                });

            countryRow.append("td")
                .attr("colspan", 2)
                .text(countryCode);

            countryRegions.forEach(region => {
                const tr = tbody.append("tr")
                    .attr("class", "region-row")
                    .classed("selected", this.selected[region.id])
                    .attr("id", "row-" + region.id);

                tr.append("td")
                    .append("input")
                    .attr("type", "checkbox")
                    .property("checked", this.selected[region.id])
                    .on("change", (event) => {
                        this.selected[region.id] = event.target.checked;
                        this.updateAll();
                    });

                tr.append("td").text(region.properties.CNTR_CODE);
                tr.append("td").text(region.properties.NUTS_NAME);
            });
        });
    }

    updateSelectAllButton() {
        const allSelected = Object.keys(this.selected).length > 0 && Object.values(this.selected).every(v => v);
        const btn = d3.select("#select-all-btn");
        btn.text(allSelected ? "Deselect All" : "Select All");
    }

    showTooltip(event, d) {
        const name = typeof this.nameField === 'function' ? this.nameField(d) : d.properties[this.nameField] || d.properties.name || d.id;
        
        d3.select("#map-tooltip")
            .style("opacity", 1)
            .html(`<strong>${this.tooltipPrefix}:</strong> ${name}`);
        this.moveTooltip(event);
    }

    moveTooltip(event) {
        d3.select("#map-tooltip")
            .style("left", (event.pageX + 12) + "px")
            .style("top", (event.pageY - 28) + "px");
    }

    hideTooltip() {
        d3.select("#map-tooltip")
            .style("opacity", 0);
    }
    
    showErrorMessage(message) {
        const errorTooltip = d3.select("#map-tooltip");
        errorTooltip.style("opacity", 1)
                    .style("background", "rgba(200, 0, 0, 0.95)")
                    .style("left", "50%")
                    .style("top", "50%")
                    .style("transform", "translate(-50%, -50%)")
                    .html(`<strong>Error:</strong> ${message}`);
        
        setTimeout(() => {
            errorTooltip.style("opacity", 0).style("background", "rgba(44, 62, 80, 0.95)");
        }, 4000);
    }

    handleDownload(url, buttonElement) {
        const filteredFeatures = this.features
            .filter(f => this.selected[f.id])
            .map(f => f.geojson); 

        if (filteredFeatures.length === 0) {
            this.showErrorMessage("Please select at least one region to download.");
            return;
        }

        const filteredData = {
            type: "FeatureCollection",
            features: filteredFeatures
        };

        const originalText = buttonElement.text();
        buttonElement.property("disabled", true).text("Preparing...");

        fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(filteredData)
        })
        .then(response => {
            buttonElement.property("disabled", false).text(originalText);
            if (!response.ok) {
                return response.json().then(err => { 
                    throw new Error(err.error || "Server responded with an error."); 
                }).catch(() => {
                    throw new Error(`HTTP error ${response.status}: Failed to get map data.`);
                });
            }
            return response.blob();
        })
        .then(blob => {
            const downloadUrl = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = downloadUrl;
            a.download = "map_data.zip";
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(downloadUrl);
        })
        .catch(error => {
            console.error("Download Error:", error);
            buttonElement.property("disabled", false).text(originalText);
            this.showErrorMessage(error.message || "Failed to download map data.");
        });
    }
}
