import axios from "axios";
import Papa from "papaparse";
import { API_CONFIG } from "../constants/CONSTANTS.js";
import config from "../../config.js";
import type { RawFireRecord } from "../shared/types.js";

export const fetchRegionData = async (
  regionName: string,
  coordinates: string
): Promise<RawFireRecord[]> => {
  const URL = `${API_CONFIG.BASE_URL}/${config.MAP_KEY}/${API_CONFIG.SOURCE}/${coordinates}/${API_CONFIG.DURATION}`;

  // Without a timeout a stalled FIRMS request hangs the whole cycle indefinitely,
  // and `isInitiateRunning` then blocks every scheduled run that follows.
  const response = await axios.get<string>(URL, { timeout: 30_000 });
  if (!response.data) {
    console.log(`no data available for ${regionName}`);
    return [];
  }
  const parsedResponse = Papa.parse<RawFireRecord>(response.data, {
    header: true,
    delimiter: ",",
    skipEmptyLines: true,
  });
  if (parsedResponse.errors.length > 0) {
    console.log("Error parsing data:", parsedResponse.errors);
    return [];
  }
  const regionFireData = parsedResponse.data.map((record) => ({
    ...record,
    region: regionName,
  }));
  return regionFireData;
};
