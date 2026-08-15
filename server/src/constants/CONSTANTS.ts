export const API_CONFIG = {
  DURATION: 2,
  SOURCE: "VIIRS_SNPP_NRT",
  BASE_URL: "https://firms.modaps.eosdis.nasa.gov/api/area/csv",
} as const;

/**
 * A FIRMS area bounding box: "west,south,east,north"
 * — i.e. minLon,minLat,maxLon,maxLat. LONGITUDE FIRST.
 *
 * Getting this backwards is silent-ish and total: FIRMS rejects the whole request
 * with HTTP 400 "Invalid area coordinate. Expects: [-90..90]" as soon as a
 * longitude lands in a latitude slot, so every region fails and no data is fetched.
 */
export type BoundingBox = string;

const COUNTRY_BOUNDS: Record<string, BoundingBox> = {
  // North America
  usa_west: "-125.0,32.0,-100.0,49.0",
  usa_east: "-100.0,24.0,-65.0,50.0",
  canada_west: "-141.0,48.0,-100.0,70.0",
  canada_east: "-100.0,45.0,-52.0,70.0",
  mexico: "-118.0,14.0,-86.0,33.0",
  alaska: "-180.0,51.0,-130.0,72.0",

  // Central America & Caribbean
  central_america: "-92.0,7.0,-77.0,18.0",
  caribbean: "-85.0,10.0,-60.0,24.0",

  // South America
  brazil_north: "-75.0,-10.0,-45.0,5.0",
  brazil_south: "-60.0,-35.0,-40.0,-10.0",
  andes: "-80.0,-55.0,-60.0,10.0",
  south_america_east: "-60.0,-40.0,-35.0,-20.0",

  // Europe
  western_europe: "-10.0,36.0,10.0,55.0",
  eastern_europe: "10.0,45.0,40.0,60.0",
  scandinavia: "5.0,55.0,30.0,71.0",
  southern_europe: "-5.0,35.0,25.0,47.0",
  uk_ireland: "-10.0,50.0,2.0,59.0",
  russia_west: "30.0,45.0,60.0,70.0",

  // Africa
  north_africa: "-20.0,15.0,50.0,38.0",
  west_africa: "-20.0,5.0,15.0,15.0",
  central_africa: "10.0,-10.0,30.0,10.0",
  east_africa: "25.0,-10.0,52.0,15.0",
  south_africa: "10.0,-35.0,40.0,-5.0",
  madagascar: "43.0,-26.0,51.0,-12.0",

  // Middle East
  middle_east: "35.0,12.0,60.0,42.0",
  arabian_peninsula: "35.0,12.0,60.0,30.0",

  // South Asia
  india: "68.0,8.0,97.0,35.0",
  pakistan_afghanistan: "60.0,23.0,75.0,38.0",

  // Southeast Asia
  indochina: "95.0,10.0,110.0,28.0",
  indonesia_malaysia: "95.0,-10.0,140.0,10.0",
  philippines: "115.0,5.0,130.0,20.0",

  // East Asia
  china_east: "105.0,20.0,125.0,45.0",
  china_west: "75.0,30.0,105.0,45.0",
  japan_korea: "125.0,30.0,145.0,45.0",
  mongolia: "85.0,40.0,120.0,55.0",

  // Russia & Central Asia
  russia_central: "60.0,50.0,120.0,70.0",
  russia_east: "120.0,50.0,180.0,70.0",
  central_asia: "45.0,35.0,75.0,55.0",

  // Oceania
  australia_east: "140.0,-40.0,155.0,-10.0",
  australia_west: "113.0,-35.0,140.0,-15.0",
  australia_north: "120.0,-20.0,145.0,-10.0",
  new_zealand: "165.0,-48.0,180.0,-34.0",
  papua_new_guinea: "140.0,-10.0,155.0,0.0",

  // Island Regions
  hawaii: "-160.0,18.0,-154.0,23.0",
  greenland: "-75.0,60.0,-10.0,84.0",
  iceland: "-25.0,63.0,-13.0,67.0",
  siberian_islands: "100.0,70.0,160.0,80.0",

  // Additional Critical Fire Regions
  california: "-125.0,32.0,-114.0,42.0",
  amazon_basin: "-75.0,-15.0,-50.0,5.0",
  congo_basin: "15.0,-5.0,30.0,5.0",
  borneo: "110.0,-5.0,120.0,10.0",
  sumatra: "95.0,-5.0,110.0,5.0",
};

export default COUNTRY_BOUNDS;
