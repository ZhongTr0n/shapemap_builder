from pytopojson import topology

def geojson_to_topojson(geojson_data, quantization=15):
    topo = topology.Topology()
    topojson_data = topo({"data": geojson_data}, quantization=quantization)  # Changed "layer" to "data"

    return topojson_data

