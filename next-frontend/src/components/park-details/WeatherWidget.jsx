import React, { useState, useEffect } from 'react';
import { Cloud, CloudRain, Sun, Wind, Droplets, Eye, Snowflake } from '@components/icons';
import Spinner from '../common/Spinner';
import weatherService from '../../services/weatherService.ts';
import { logWeatherWidgetUsage } from '../../utils/analytics';

const WeatherWidget = ({ parkCode, latitude, longitude, parkName: _parkName, onCurrentWeather }) => {
  const [weatherData, setWeatherData] = useState(null);
  const [forecastData, setForecastData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Weather data state
  // const [weatherError, setWeatherError] = useState(null); // Removed unused state

  useEffect(() => {
    const fetchWeatherData = async () => {
      if (!parkCode || !latitude || !longitude) {
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setError(null);

        const { current: currentWeather, forecast } = await weatherService.getParkWeather(parkCode);

        setWeatherData(currentWeather);
        setForecastData(forecast);
        if (Number.isFinite(currentWeather?.main?.temp)) {
          onCurrentWeather?.({
            temp: Math.round(currentWeather.main.temp),
            condition: currentWeather.weather?.[0]?.description || '',
          });
        }

        // Log successful weather widget usage
        logWeatherWidgetUsage(_parkName || 'unknown', true);
      } catch (err) {
        console.error('Error fetching weather data:', err);
        
        // eslint-disable-next-line no-unused-vars
        let _errorType = 'unknown';
        if (err.message?.includes('rate limit')) {
          setError('Weather data temporarily unavailable due to high usage. Please try again later.');
          _errorType = 'rate_limit';
        } else if (err.message?.includes('API key')) {
          setError('Weather service configuration issue. Please contact support.');
          // eslint-disable-next-line no-unused-vars
          const _errorType = 'api_key';
        } else {
          setError('Unable to load weather data. Please try again later.');
          // eslint-disable-next-line no-unused-vars
          const _errorType = 'general';
        }
        
        // Log weather widget error
        logWeatherWidgetUsage(_parkName || 'unknown', false, null);
      } finally {
        setLoading(false);
      }
    };

    fetchWeatherData();
  }, [parkCode, latitude, longitude]);

  // Process weather data for display
  const getDisplayWeather = () => {
    // Without a real temperature there is nothing to show; never fill in a made-up one.
    if (loading || error || !Number.isFinite(weatherData?.main?.temp)) {
      return null;
    }

    const current = weatherData;
    const forecast = forecastData;

    return {
      current: {
        temp: Math.round(current.main.temp),
        condition: current.weather?.[0]?.description || '',
        humidity: current.main.humidity,
        windSpeed: Number.isFinite(current.wind?.speed) ? Math.round(current.wind.speed) : undefined,
        visibility: Number.isFinite(current.visibility) ? Math.round(current.visibility / 1609.34) : undefined, // meters to miles
        icon: getWeatherIconFromCode(current.weather?.[0]?.icon),
      },
      forecast: forecast?.list ? groupForecastByDay(forecast.list) : []
    };
  };

  // Group forecast data by day to avoid duplicate day names
  const groupForecastByDay = (forecastList) => {
    const dailyForecast = {};
    
    // Group forecast entries by day
    forecastList.forEach((item) => {
      if (!Number.isFinite(item.main?.temp)) return;
      const date = new Date(item.dt * 1000);
      const dayKey = date.toDateString();
      
      if (!dailyForecast[dayKey]) {
        dailyForecast[dayKey] = {
          day: date.toLocaleDateString('en-US', { weekday: 'short' }),
          temps: [],
          icons: []
        };
      }
      
      dailyForecast[dayKey].temps.push(item.main.temp);
      dailyForecast[dayKey].icons.push(item.weather?.[0]?.icon || '02d');
    });
    
    // Convert to array and calculate high/low temps for each day
    return Object.values(dailyForecast)
      .slice(0, 5) // Limit to 5 days
      .map(day => ({
        day: day.day,
        high: Math.round(Math.max(...day.temps)),
        low: Math.round(Math.min(...day.temps)),
        icon: getWeatherIconFromCode(day.icons[Math.floor(day.icons.length / 2)]) // Use middle forecast icon
      }));
  };

  // Helper function to convert Fahrenheit to Celsius
  const fahrenheitToCelsius = (fahrenheit) => {
    return Math.round((fahrenheit - 32) * 5/9);
  };

  const getWeatherIconFromCode = (iconCode) => {
    if (!iconCode) return 'cloud';
    
    // Clear sky
    if (iconCode.includes('01')) return 'sun';
    
    // Cloudy conditions
    if (iconCode.includes('02') || iconCode.includes('03') || iconCode.includes('04')) return 'cloud';
    
    // Rain conditions
    if (iconCode.includes('09') || iconCode.includes('10') || iconCode.includes('11')) return 'rain';
    
    // Snow conditions
    if (iconCode.includes('13')) return 'snow';
    
    // Fog/mist conditions
    if (iconCode.includes('50')) return 'cloud';
    
    return 'cloud';
  };

  const getWeatherIcon = (icon) => {
    switch (icon) {
      case 'sun': return Sun;
      case 'cloud': return Cloud;
      case 'rain': return CloudRain;
      case 'snow': return Snowflake;
      default: return Cloud;
    }
  };

  // Sun is orange, not --icon-warning: the amber is too faint on the light tan box.
  const weatherIconColor = (icon) => {
    switch (icon) {
      case 'sun': return 'var(--icon-event)';
      case 'snow': return 'var(--icon-water)';
      default: return 'var(--icon-discovery)';
    }
  };

  const displayWeather = getDisplayWeather();
  const CurrentIcon = getWeatherIcon(displayWeather?.current.icon);

  return (
    <div id="park-forecast" className="park-box park-weather" aria-busy={loading}>
      <div className="flex items-center justify-between gap-3">
        <h3>Weather Forecast</h3>
        {loading && <Spinner size={20} />}
      </div>

      {error && (
        <div className="mt-3" role="status">
          <p className="park-small">{error}</p>
          <p className="park-small">
            {error.includes('key') ? 'Please configure your OpenWeatherAPI key' : 'Weather data unavailable'}
          </p>
        </div>
      )}

      {!displayWeather && !loading && !error && (
        <p className="park-small mt-3">Weather data not available</p>
      )}

      {displayWeather && (
        <>
          <div className="park-weather__now">
            <div className="min-w-0">
              <div className="park-weather__temp">
                {displayWeather.current.temp}°F
                <span>({fahrenheitToCelsius(displayWeather.current.temp)}°C)</span>
              </div>
              <p className="park-small">{displayWeather.current.condition}</p>
            </div>
            <CurrentIcon size={52} style={{ color: weatherIconColor(displayWeather.current.icon) }} />
          </div>

          <div className="park-weather__more">
            {displayWeather.current.humidity !== undefined && <span><Droplets size={16} style={{ color: 'var(--icon-water)' }} />{displayWeather.current.humidity}%</span>}
            {displayWeather.current.windSpeed !== undefined && <span><Wind size={16} style={{ color: 'var(--icon-discovery)' }} />{displayWeather.current.windSpeed} mph</span>}
            {displayWeather.current.visibility !== undefined && <span><Eye size={16} style={{ color: 'var(--icon-nature)' }} />{displayWeather.current.visibility} mi</span>}
          </div>

          <ul className="park-weather__days">
            {displayWeather.forecast.map((day, index) => {
              const Icon = getWeatherIcon(day.icon);
              return (
                <li key={index}>
                  <span>{day.day}</span>
                  <Icon style={{ color: weatherIconColor(day.icon) }} />
                  <b>{day.high}°F</b>
                  <span>{day.low}°F</span>
                  <small>
                    ({fahrenheitToCelsius(day.high)}°/{fahrenheitToCelsius(day.low)}°C)
                  </small>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
};

export default WeatherWidget;
