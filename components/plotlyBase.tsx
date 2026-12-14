"use client";

// Build the React Plotly component from the lightweight dist bundle so we don't
// pull in the full plotly.js source. This module is loaded only on the client
// (via next/dynamic with ssr:false) because Plotly needs `window`.
import Plotly from "plotly.js-dist-min";
import createPlotlyComponent from "react-plotly.js/factory";

export default createPlotlyComponent(Plotly);
