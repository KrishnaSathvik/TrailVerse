import { getApiBaseUrl } from './apiBase';

export async function getLandingDailyFeedServer() {
  try {
    const response = await fetch(`${getApiBaseUrl()}/feed/daily`, {
      next: { revalidate: 1800 },
    });
    if (!response.ok) return null;
    const payload = await response.json();
    const data = payload?.data ?? payload;
    if (!data?.parkOfDay || !data?.natureFact) return null;
    return {
      parkOfDay: data.parkOfDay,
      natureFact: data.natureFact,
    };
  } catch {
    return null;
  }
}
