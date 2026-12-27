import pkg from '../../../package.json';
import { APP_VERSION } from './version';

describe('APP_VERSION', () => {
  it('est identique à la version de package.json', () => {
    expect(APP_VERSION).toBe(pkg.version);
  });

  it('suit le format SemVer', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
