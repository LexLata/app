// Tauri-Startgrenze für mobile Integrationstests mit iOS und ohne Start-Tiefenlink.
import { vi } from 'vitest';

const mobileIosStartAttrappe = vi.hoisted(() => ({ getCurrent: vi.fn() }));

vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'ios' }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({
  getCurrent: mobileIosStartAttrappe.getCurrent,
}));

export { mobileIosStartAttrappe };
