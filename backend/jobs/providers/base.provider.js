/**
 * Base contract for job providers.
 * Each provider must implement search() and return normalized job objects.
 */
export class BaseJobProvider {
  constructor({ name, slug, enabled = true }) {
    this.name = name;
    this.slug = slug;
    this.enabled = enabled;
  }

  /**
   * @param {object} params
   * @param {string} [params.keyword]
   * @param {string} [params.location]
   * @param {boolean} [params.remote]
   * @param {number} [params.limit]
   * @returns {Promise<object[]>}
   */
  async search(_params) {
    throw new Error(`${this.slug}.search() not implemented`);
  }

  async withTimeout(promise, ms = 12000) {
    let timer;
    try {
      return await Promise.race([
        promise,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(`${this.slug} timed out after ${ms}ms`)), ms);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
}
