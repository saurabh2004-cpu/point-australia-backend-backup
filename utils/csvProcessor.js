import { Worker } from "worker_threads";
import path from "path";
import os from "os";
import fs from "fs";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class CSVProcessor {
    constructor() {
        this.numWorkers = Math.max(1, os.cpus().length - 1);
        console.log(`CSVProcessor initialized with workers: ${this.numWorkers}`);
    }

    splitCSV(filePath) {
        console.log("=== STARTING PROCESS FILE ===");
        console.log("Current file directory (__dirname):", __dirname);
        console.log("Current working directory:", process.cwd());



        const fileData = fs.readFileSync(filePath, "utf8");
        const lines = fileData.split(/\r?\n/);
        console.log("Total lines in file:", lines.length);

        const header = lines[0];
        const dataRows = lines.slice(1).filter(Boolean);
        console.log("Data rows after skipping headers:", dataRows.length);

        const workersCount = os.cpus().length;
        const chunkSize = Math.ceil(dataRows.length / workersCount);

        const chunks = [];
        for (let i = 0; i < dataRows.length; i += chunkSize) {
            chunks.push(dataRows.slice(i, i + chunkSize));
        }

        console.log(`Split ${dataRows.length} rows into ${chunks.length} chunks`);
        return { header, chunks };
    }

    async processFile(filePath) {
        const { chunks } = this.splitCSV(filePath);
        const workerPath = path.resolve(__dirname, "../workers/products-csv-worker.js");

        console.log("Worker path:", workerPath);

        if (!fs.existsSync(workerPath)) {
            throw new Error(`❌ Worker file not found at path: ${workerPath}`);
        }

        const results = [];
        const promises = chunks.map((chunk, index) => {
            return new Promise((resolve, reject) => {
                const worker = new Worker(workerPath, {
                    workerData: { chunk, chunkIndex: index },
                });

                worker.on("message", (msg) => {
                    console.log(`Worker ${index} finished chunk`);
                    results.push(msg);
                    resolve(msg);
                });

                worker.on("error", (err) => {
                    console.error(`Worker ${index} error:`, err);
                    reject(err);
                });

                worker.on("exit", (code) => {
                    if (code !== 0) console.error(`Worker ${index} exited with code ${code}`);
                });
            });
        });

        await Promise.all(promises);
        console.log("✅ All workers completed");
        return results;
    }
}

export default CSVProcessor;