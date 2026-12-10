import {workerData} from "node:worker_threads";
import {runCollector} from "../collector.mjs";
await runCollector({env:workerData});
