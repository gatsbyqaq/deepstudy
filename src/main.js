import "@fontsource/source-serif-4/400.css";
import "@fontsource/source-serif-4/600.css";
import "./style.css";
import { start } from "./app.js";
import { loadDict } from "./dict.js";

loadDict().finally(() => start());
