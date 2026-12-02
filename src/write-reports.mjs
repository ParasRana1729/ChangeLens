import { copyFile, lstat, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

async function isExistingReport(path) {
  try {
    const stats = await lstat(path);
    if (!stats.isFile()) throw new Error(`${path} must be a regular file.`);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

export async function writeReports(directory, html, json) {
  const staging = join(directory, '.changelens-write.lock');
  const reports = [
    { name: 'report.json', content: json },
    { name: 'report.html', content: html },
  ];
  const published = [];
  let ownsStaging = false;
  let keepStaging = false;

  try {
    await mkdir(directory, { recursive: true });
    try {
      await mkdir(staging);
      ownsStaging = true;
    } catch (error) {
      if (error.code === 'EEXIST') {
        throw new Error(`Another write holds ${staging}. Wait for it to finish or choose a different --out directory.`);
      }
      throw error;
    }

    for (const report of reports) {
      report.destination = join(directory, report.name);
      report.staged = join(staging, report.name);
      if (await isExistingReport(report.destination)) {
        report.backup = `${report.staged}.bak`;
        await copyFile(report.destination, report.backup);
      }
      await writeFile(report.staged, report.content, { encoding: 'utf8', flush: true });
    }

    for (const report of reports) {
      await rename(report.staged, report.destination);
      published.push(report);
    }
  } catch (error) {
    for (const report of published.reverse()) {
      try {
        if (report.backup) await rename(report.backup, report.destination);
        else await rm(report.destination, { force: true });
      } catch {
        keepStaging = true;
      }
    }
    const recovery = keepStaging ? ` Restore the previous report from ${staging} if it is needed.` : '';
    throw new Error(`Could not write reports to ${directory}. ${error.message} Use a writable --out directory.${recovery}`, { cause: error });
  } finally {
    if (ownsStaging && !keepStaging) {
      try {
        await rm(staging, { recursive: true, force: true });
      } catch (error) {
        throw new Error(`Could not clean up ${staging}. Remove that staging directory or choose a different --out directory.`, { cause: error });
      }
    }
  }
}
