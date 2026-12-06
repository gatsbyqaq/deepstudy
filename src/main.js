import "./fonts.css";
import "./style.css";
import { start } from "./app.js";
import { loadDict } from "./dict.js";

loadDict().finally(() => start());
