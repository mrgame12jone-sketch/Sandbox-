const Settings = {
  defaults: { sensitivity: 1.0, volume: 0.5, quality: 'medium', shadows: 'on', fps: 'off' },
  data: {},
  load() {
    try {
      const raw = localStorage.getItem('sandbox_settings');
      this.data = raw ? { ...this.defaults, ...JSON.parse(raw) } : { ...this.defaults };
    } catch(e) { this.data = { ...this.defaults }; }
  },
  save() { try { localStorage.setItem('sandbox_settings', JSON.stringify(this.data)); } catch(e) {} },
  get(k) { return this.data[k]; },
  set(k,v) { this.data[k] = v; this.save(); }
};
Settings.load();