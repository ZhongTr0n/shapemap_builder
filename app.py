import io
import json
import zipfile
import os
import logging
from typing import Dict, Any

from flask import Flask, request, jsonify, send_file, render_template, Response
import geopandas as gpd
from utils.converter import geojson_to_topojson

class Config:
    """Base configuration."""
    DEBUG = os.environ.get('FLASK_DEBUG', 'False').lower() == 'true'
    JSON_AS_ASCII = False

app = Flask(__name__)
app.config.from_object(Config)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def create_zip_response(geojson_data: Dict[str, Any], topojson_data: Dict[str, Any], filename: str = "map_data.zip") -> Response:
    """
    Helper function to bundle GeoJSON and TopoJSON into a ZIP file 
    and return it as a Flask response.
    """
    try:
        geojson_str = json.dumps(geojson_data, ensure_ascii=False, indent=2)
        topojson_str = json.dumps(topojson_data, ensure_ascii=False, indent=2)

        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zipf:
            zipf.writestr('map_geojson.json', geojson_str)
            zipf.writestr('map_topojson.json', topojson_str)
        
        buf.seek(0)

        return send_file(
            buf,
            mimetype='application/zip',
            as_attachment=True,
            download_name=filename
        )
    except Exception as e:
        logger.error(f"Error creating zip response: {e}")
        return jsonify({"error": "Failed to generate map files."}), 500

# --- Page Routes ---

@app.route('/')
@app.route('/world')
def world_page():
    return render_template('world.html', title="World Page")

@app.route('/europe-countries')
def europe_countries_page():
    return render_template('europe.html', title="Europe (countries)")

@app.route('/europe-regions')
def europe_regions_page():
    return render_template('europe_regions.html', title="Europe (regions)")

@app.route('/us')
def us_page():
    return render_template('us.html', title="United States")

@app.route('/china')
def china_page():
    return render_template('china.html', title="China")

@app.route('/support')
def support_page():
    return render_template('support.html', title="Support")

@app.route('/custom')
def custom_page():
    return render_template('custom.html', title="Custom Maps")

@app.route('/about')
def about_page():
    return render_template('about.html', title="About")

# --- API / Logic Routes ---

@app.route('/download_topojson', methods=['POST'])
def download_topojson():
    """
    Endpoint to convert incoming GeoJSON to TopoJSON and return both zipped.
    """
    geojson_data = request.get_json()

    if not geojson_data:
        return jsonify({"error": "No GeoJSON data received"}), 400

    try:
        # Convert GeoJSON to TopoJSON 
        topojson_data = geojson_to_topojson(geojson_data, quantization=1000000)
        
        return create_zip_response(geojson_data, topojson_data)
    
    except Exception as e:
        logger.error(f"Error in download_topojson: {e}")
        return jsonify({"error": str(e)}), 500


@app.route('/downloadandaggregate_topojson', methods=['POST'])
def downloadandaggregate_topojson():
    """
    Endpoint to aggregate regions (dissolve) by Country Code, 
    then convert to TopoJSON, and return both zipped.
    """
    geojson_data = request.get_json()

    if not geojson_data:
        return jsonify({"error": "No GeoJSON data received"}), 400

    try:
        # Convert GeoJSON to Geodf
        gdf = gpd.GeoDataFrame.from_features(geojson_data["features"])

        if 'NUTS_ID' not in gdf.columns:
             return jsonify({"error": "Data missing required 'NUTS_ID' field for aggregation"}), 400

        gdf['CNTR_CODE'] = gdf['NUTS_ID'].str[:2]

        gdf_country = gdf.dissolve(by='CNTR_CODE', as_index=False)
        geojson_agg = json.loads(gdf_country.to_json())
        topojson_data = geojson_to_topojson(geojson_agg, quantization=1000000)

        return create_zip_response(geojson_agg, topojson_data)

    except Exception as e:
        logger.error(f"Error in downloadandaggregate_topojson: {e}")
        return jsonify({"error": "Aggregation failed due to server error"}), 500


if __name__ == '__main__':
    app.run(debug=app.config['DEBUG'])
