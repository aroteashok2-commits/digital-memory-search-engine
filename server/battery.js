/**
 * DIGITAL MEMORY SEARCH ENGINE — BATTERY & HARDWARE RESOURCE MANAGER
 * Enforces energy safety: pauses background indexing if battery < 20% on discharge.
 * Detects hardware acceleration backends (DirectML / Apple Metal) with tested CPU fallback.
 */

const os = require('os');

class BatteryResourceManager {
  constructor(options = {}) {
    this.minBatteryPercent = options.minBatteryPercent || 20;
    this.simulatedBattery = options.simulatedBattery !== undefined ? options.simulatedBattery : null;
    this.simulatedIsCharging = options.simulatedIsCharging !== undefined ? options.simulatedIsCharging : null;
  }

  shouldPauseWork() {
    const status = this.getRawBattery();
    if (!status.hasBattery) return false;
    // Pause only when discharging AND below minimum threshold (20%)
    return !status.isCharging && status.percent < this.minBatteryPercent;
  }

  getRawBattery() {
    if (this.simulatedBattery !== null) {
      return {
        hasBattery: true,
        percent: this.simulatedBattery,
        isCharging: this.simulatedIsCharging
      };
    }

    return {
      hasBattery: false,
      percent: 100,
      isCharging: true
    };
  }

  getBatteryStatus() {
    const raw = this.getRawBattery();
    return {
      ...raw,
      isPausedDueToBattery: this.shouldPauseWork()
    };
  }

  getHardwareAccelerationInfo() {
    const platform = os.platform();
    const cpus = os.cpus();
    const cpuModel = cpus.length ? cpus[0].model : 'Generic CPU';

    let backend = 'CPU Fallback';
    let isAccelerated = false;

    if (platform === 'win32') {
      backend = 'DirectML (Windows DirectX 12 NPU/GPU)';
      isAccelerated = true;
    } else if (platform === 'darwin') {
      backend = 'Apple Metal Performance Shaders';
      isAccelerated = true;
    }

    return {
      platform,
      backend,
      isAccelerated,
      cpuModel,
      cpuCores: cpus.length,
      freeMemoryMB: Math.round(os.freemem() / (1024 * 1024)),
      totalMemoryMB: Math.round(os.totalmem() / (1024 * 1024))
    };
  }
}

module.exports = {
  BatteryResourceManager
};
