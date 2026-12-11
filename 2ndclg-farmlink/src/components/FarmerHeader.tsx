import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Search, X, Save, User, Phone, MapPin, Loader2, LogOut } from 'lucide-react';
import { getNotifications, markNotificationRead, markAllNotificationsRead, logout } from '../system/api-client';
import { getCurrentUser, getFarmerProfile, updateFarmerProfile, FarmerProfile } from '../system/api-client';
import { useAppMode } from '../system/AppModeContext';

interface WeatherData {
  temperature: number;
  condition: string;
  icon: 'sun' | 'cloud-sun' | 'cloud' | 'rain' | 'snow' | 'lightning' | 'wind';
  humidity: number;
  windSpeed: number;
}

interface Notification {
  id: string;
  title: string;
  message: string;
  type: string;
  read: boolean;
  createdAt: string;
  linkTo?: string;
}

interface FarmerHeaderProps {
  onNotificationClick?: (linkTo: string) => void;
}

const INDIAN_STATES = [
  'Maharashtra', 'Karnataka', 'Madhya Pradesh', 'Gujarat', 'Rajasthan',
  'Punjab', 'Haryana', 'Uttar Pradesh', 'Tamil Nadu', 'Andhra Pradesh',
  'Kerala', 'West Bengal', 'Bihar', 'Odisha', 'Telangana', 'Jharkhand'
];

const SEARCH_SUGGESTIONS = [
  { label: 'Crops', path: '/farmer/produce', keywords: ['crop', 'crops', 'produce', 'vegetable', 'fruit'] },
  { label: 'Orders', path: '/farmer/orders', keywords: ['order', 'orders', 'buyer', 'purchase'] },
  { label: 'Suppliers', path: '/buyer/suppliers', keywords: ['supplier', 'suppliers', 'fpo', 'farmer'] },
  { label: 'Marketplace', path: '/marketplace', keywords: ['market', 'marketplace', 'sell', 'buy'] },
  { label: 'AI Insights', path: '/ai-insights', keywords: ['ai', 'insights', 'forecast', 'price'] },
  { label: 'Quality Verify', path: '/farmer/quality-verify', keywords: ['quality', 'verify', 'certificate', 'lab'] },
];

export const FarmerHeader: React.FC<FarmerHeaderProps> = ({ onNotificationClick }) => {
  const navigate = useNavigate();
  const [user, setUser] = useState(getCurrentUser());
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [location, setLocation] = useState({ city: 'Pune', state: 'Maharashtra', loading: true });
  // Geolocation coordinates are passed to the backend so the header shows the
  // farmer's actual weather instead of a hardcoded Pune reading.
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [profile, setProfile] = useState<FarmerProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileSaving, setProfileSaving] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchSuggestions, setShowSearchSuggestions] = useState(false);
  const [editForm, setEditForm] = useState({
    name: '',
    phone: '',
    village: '',
    district: '',
    state: 'Maharashtra',
    pincode: '',
  });
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fetchLocation = async () => {
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            const { latitude, longitude } = pos.coords;
            setCoords({ lat: latitude, lon: longitude });
            try {
              const res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json`);
              const data = await res.json();
              setLocation({
                city: data.address?.city || data.address?.town || data.address?.village || data.address?.suburb || 'your area',
                state: data.address?.state || '',
                loading: false,
              });
            } catch {
              setLocation({ city: 'your area', state: '', loading: false });
            }
          },
          () => {
            setLocation({ city: 'Pune', state: 'Maharashtra', loading: false });
          }
        );
      } else {
        setLocation({ city: 'Pune', state: 'Maharashtra', loading: false });
      }
    };
    fetchLocation();
  }, []);

  // Weather comes from our own /api/weather route (Open-Meteo, no key needed).
  // It re-runs when geolocation resolves and every 10 minutes afterwards, so
  // the header never stays stuck on one reading. No invented fallback: if the
  // service is unreachable the widget says so instead of showing a fake 28°C.
  useEffect(() => {
    let cancelled = false;
    const fetchWeather = async (force = false) => {
      setWeatherLoading(true);
      try {
        const params = new URLSearchParams();
        if (coords) {
          params.set('lat', String(coords.lat));
          params.set('lon', String(coords.lon));
        } else if (location.city && location.city !== 'your area') {
          params.set('city', location.city);
          if (location.state) params.set('state', location.state);
        }
        if (force) params.set('refresh', '1');
        const res = await fetch(`/api/weather${params.size ? `?${params}` : ''}`);
        if (!res.ok) throw new Error(`Weather service returned ${res.status}`);
        const json = await res.json();
        const w = json?.data;
        if (!w || !Number.isFinite(Number(w.temp))) throw new Error('No weather reading');
        if (cancelled) return;
        setWeather({
          temperature: Math.round(Number(w.temp)),
          condition: w.condition || 'Unknown',
          icon: weatherIcon(w.icon),
          humidity: Math.round(Number(w.humidity) || 0),
          windSpeed: Math.round(Number(w.wind) || 0),
        });
      } catch {
        if (!cancelled) setWeather(null);
      } finally {
        if (!cancelled) setWeatherLoading(false);
      }
    };
    fetchWeather();
    const timer = window.setInterval(() => fetchWeather(true), 10 * 60 * 1000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [coords, location.city, location.state]);

  const fetchNotifications = useCallback(async () => {
    try {
      const data = await getNotifications();
      setNotifications(data.notifications || []);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { fetchNotifications(); }, [fetchNotifications]);

  useEffect(() => {
    const interval = setInterval(fetchNotifications, 30000);
    return () => clearInterval(interval);
  }, [fetchNotifications]);

  useEffect(() => {
    const loadProfile = async () => {
      setProfileLoading(true);
      try {
        const data = await getFarmerProfile();
        if (data.profile) {
          setProfile(data.profile);
          setEditForm({
            name: data.profile.user?.name || '',
            phone: data.profile.user?.phone || '',
            village: data.profile.village || '',
            district: data.profile.district || '',
            state: data.profile.state || 'Maharashtra',
            pincode: data.profile.pincode || '',
          });
        }
      } catch { /* ignore */ }
      setProfileLoading(false);
    };
    loadProfile();
  }, []);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setShowNotifications(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setShowProfile(false);
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setShowSearchSuggestions(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const unreadCount = notifications.filter(n => !n.read).length;

  const handleMarkRead = async (id: string) => {
    try {
      await markNotificationRead(id);
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
    } catch { /* ignore */ }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsRead();
      setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    } catch { /* ignore */ }
  };

  const handleProfileSave = async () => {
    setProfileSaving(true);
    try {
      await updateFarmerProfile({
        village: editForm.village,
        district: editForm.district,
        state: editForm.state,
        pincode: editForm.pincode,
      });
      setProfile(prev => prev ? { ...prev, village: editForm.village, district: editForm.district, state: editForm.state, pincode: editForm.pincode } : prev);
      setEditMode(false);
    } catch { /* ignore */ }
    setProfileSaving(false);
  };

  const handleProfileCancel = () => {
    if (profile) {
      setEditForm({
        name: profile.user?.name || '',
        phone: profile.user?.phone || '',
        village: profile.village || '',
        district: profile.district || '',
        state: profile.state || 'Maharashtra',
        pincode: profile.pincode || '',
      });
    }
    setEditMode(false);
  };

  const handleSearch = (value: string) => {
    const q = value.toLowerCase().trim();
    if (!q) return;
    
    const match = SEARCH_SUGGESTIONS.find(s => s.keywords.some(k => q.includes(k)));
    if (match) {
      navigate(match.path);
      setSearchQuery('');
      setShowSearchSuggestions(false);
    } else {
      navigate('/marketplace');
      setSearchQuery('');
      setShowSearchSuggestions(false);
    }
  };

  const filteredSuggestions = searchQuery.trim() 
    ? SEARCH_SUGGESTIONS.filter(s => 
        s.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.keywords.some(k => k.includes(searchQuery.toLowerCase()))
      )
    : SEARCH_SUGGESTIONS;

  const avatarLetter = user?.name?.charAt(0)?.toUpperCase() || 'S';

  return (
    <header className="bg-white border-b border-gray-200 px-4 sm:px-6 py-3 sticky top-0 z-50">
      <div className="flex items-center justify-between gap-4">
        {/* Left: Logo */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#1a4a2e] flex items-center justify-center">
            <span className="text-white font-black text-sm">KN</span>
          </div>
          <div className="hidden sm:block">
            <div className="text-sm font-bold text-gray-900 leading-tight">KisanNexus</div>
            <div className="text-[10px] text-gray-500 font-medium">Farmer Dashboard</div>
          </div>
        </div>

        {/* Center: Search Bar */}
        <div className="flex-1 max-w-xl mx-4" ref={searchRef}>
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setShowSearchSuggestions(true); }}
              onFocus={() => setShowSearchSuggestions(true)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(searchQuery); }}
              placeholder="Search crops, orders, suppliers ..."
              className="w-full h-10 pl-10 pr-10 rounded-xl border border-gray-200 bg-gray-50 text-sm text-gray-900 placeholder:text-gray-400 focus:border-[#1a4a2e] focus:ring-2 focus:ring-[#1a4a2e]/20 transition-all outline-none"
            />
            {searchQuery && (
              <button
                onClick={() => { setSearchQuery(''); setShowSearchSuggestions(false); }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            {showSearchSuggestions && filteredSuggestions.length > 0 && (
              <div className="absolute top-full mt-2 w-full bg-white rounded-xl border border-gray-200 shadow-lg z-50 overflow-hidden">
                {filteredSuggestions.map((s) => (
                  <button
                    key={s.path}
                    onClick={() => { navigate(s.path); setSearchQuery(''); setShowSearchSuggestions(false); }}
                    className="w-full text-left px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 transition-colors flex items-center justify-between"
                  >
                    <span>{s.label}</span>
                    <span className="text-xs text-gray-400">Go to {s.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Notifications + Profile */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Weather */}
          {weather && !weatherLoading && (
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-gray-50 border border-gray-100">
              <span className="text-lg">{getWeatherEmoji(weather.icon)}</span>
              <div className="text-xs">
                <div className="font-semibold text-gray-900">{weather.temperature}°C</div>
                <div className="text-gray-500">{weather.condition}</div>
              </div>
            </div>
          )}

          {/* Notification Bell */}
          <div className="relative" ref={notifRef}>
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              className="relative w-10 h-10 rounded-full bg-white border border-gray-200 shadow-sm flex items-center justify-center hover:bg-gray-50 transition-colors"
            >
              <Bell className="w-4 h-4 text-gray-600" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] bg-[#1a4a2e] rounded-full border-2 border-white flex items-center justify-center px-1">
                  <span className="text-[9px] font-bold text-white">{unreadCount > 9 ? '9+' : unreadCount}</span>
                </span>
              )}
            </button>

            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl border border-gray-200 shadow-xl z-50 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
                  <span className="font-bold text-sm text-gray-900">Notifications</span>
                  {unreadCount > 0 && (
                    <button onClick={handleMarkAllRead} className="text-xs text-[#1a4a2e] font-semibold hover:underline">
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-gray-500 text-sm">No notifications</div>
                  ) : (
                    notifications.slice(0, 10).map(n => (
                      <div
                        key={n.id}
                        onClick={() => { handleMarkRead(n.id); onNotificationClick?.(n.linkTo || ''); }}
                        className={`px-4 py-3 border-b border-gray-50 hover:bg-gray-50 cursor-pointer transition-colors ${!n.read ? 'bg-green-50/30' : ''}`}
                      >
                        <div className="flex items-start gap-3">
                          {!n.read && <span className="w-2 h-2 rounded-full bg-[#1a4a2e] mt-1.5 shrink-0" />}
                          <div className={!n.read ? '' : 'ml-5'}>
                            <p className="text-sm font-semibold text-gray-900">{n.title}</p>
                            <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{n.message}</p>
                            <p className="text-[10px] text-gray-400 mt-1">{new Date(n.createdAt).toLocaleDateString()}</p>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Divider */}
          <div className="hidden sm:block h-8 w-px bg-gray-200" />

          {/* User Profile */}
          <div className="relative" ref={profileRef}>
            <button
              onClick={() => setShowProfile(!showProfile)}
              className="hidden sm:flex items-center gap-3 hover:bg-gray-50 rounded-xl px-2 py-1.5 transition-colors"
            >
              <div className="text-right">
                <div className="text-sm font-bold text-gray-900 leading-tight">{profile?.user?.name || user?.name || 'Farmer'}</div>
                <div className="text-[11px] text-gray-500 mt-0.5">
                  {profile ? [profile.village, profile.district, profile.state].filter(Boolean).join(', ') || 'View profile' : 'View profile'}
                </div>
              </div>
              <div className="w-9 h-9 rounded-full bg-[#1a4a2e] flex items-center justify-center overflow-hidden">
                {profile?.user?.avatar || user?.avatar ? (
                  <img
                    src={profile?.user?.avatar || user?.avatar}
                    alt={`${user?.name || 'Farmer'}'s profile photo`}
                    className="w-full h-full object-cover"
                    onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                  />
                ) : (
                  <span className="text-sm font-bold text-white">{avatarLetter}</span>
                )}
              </div>
            </button>

            {showProfile && (
              <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl border border-gray-200 shadow-xl z-50 overflow-hidden">
                {profileLoading ? (
                  <div className="p-6 flex items-center justify-center">
                    <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
                  </div>
                ) : editMode ? (
                  <div className="p-4 space-y-3 max-h-[70vh] overflow-y-auto">
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-bold text-sm text-gray-900">Edit Profile</span>
                      <div className="flex gap-1">
                        <button onClick={handleProfileCancel} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
                          <X className="w-4 h-4 text-gray-500" />
                        </button>
                        <button onClick={handleProfileSave} disabled={profileSaving} className="p-1.5 rounded-lg hover:bg-green-50 transition-colors">
                          {profileSaving ? <Loader2 className="w-4 h-4 animate-spin text-green-600" /> : <Save className="w-4 h-4 text-green-600" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-1 block">Full Name</label>
                      <div className="relative">
                        <User className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                        <input
                          value={editForm.name}
                          onChange={e => setEditForm({ ...editForm, name: e.target.value })}
                          className="w-full h-9 pl-9 pr-3 rounded-lg border border-gray-200 text-sm focus:border-[#1a4a2e] focus:ring-1 focus:ring-[#1a4a2e]/20 outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-1 block">Phone</label>
                      <div className="relative">
                        <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                        <input
                          value={editForm.phone}
                          onChange={e => setEditForm({ ...editForm, phone: e.target.value })}
                          className="w-full h-9 pl-9 pr-3 rounded-lg border border-gray-200 text-sm focus:border-[#1a4a2e] focus:ring-1 focus:ring-[#1a4a2e]/20 outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-1 block">Village / City</label>
                      <div className="relative">
                        <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                        <input
                          value={editForm.village}
                          onChange={e => setEditForm({ ...editForm, village: e.target.value })}
                          className="w-full h-9 pl-9 pr-3 rounded-lg border border-gray-200 text-sm focus:border-[#1a4a2e] focus:ring-1 focus:ring-[#1a4a2e]/20 outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-1 block">District</label>
                      <div className="relative">
                        <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                        <input
                          value={editForm.district}
                          onChange={e => setEditForm({ ...editForm, district: e.target.value })}
                          className="w-full h-9 pl-9 pr-3 rounded-lg border border-gray-200 text-sm focus:border-[#1a4a2e] focus:ring-1 focus:ring-[#1a4a2e]/20 outline-none"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-1 block">State</label>
                        <select
                          value={editForm.state}
                          onChange={e => setEditForm({ ...editForm, state: e.target.value })}
                          className="w-full h-9 px-2 rounded-lg border border-gray-200 text-sm focus:border-[#1a4a2e] focus:ring-1 focus:ring-[#1a4a2e]/20 outline-none bg-white"
                        >
                          {INDIAN_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-1 block">Pincode</label>
                        <input
                          value={editForm.pincode}
                          onChange={e => setEditForm({ ...editForm, pincode: e.target.value })}
                          className="w-full h-9 px-3 rounded-lg border border-gray-200 text-sm focus:border-[#1a4a2e] focus:ring-1 focus:ring-[#1a4a2e]/20 outline-none"
                        />
                      </div>
                    </div>
                    <button
                      onClick={handleProfileSave}
                      disabled={profileSaving}
                      className="w-full h-10 mt-2 bg-[#1a4a2e] text-white rounded-lg text-sm font-semibold hover:bg-[#2d6e44] transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                    >
                      {profileSaving ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Saving...</span>
                        </>
                      ) : (
                        <>
                          <Save className="w-4 h-4" />
                          <span>Save Changes</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                      <div>
                        <p className="font-bold text-sm text-gray-900">{user?.name || 'Farmer'}</p>
                        <p className="text-xs text-gray-500">{user?.email || ''}</p>
                      </div>
                      <button
                        onClick={() => { setShowProfile(false); navigate('/farmer/profile'); }}
                        className="text-[10px] font-semibold px-3 py-1.5 rounded-full bg-[#1a4a2e] text-white hover:bg-[#1a4a2e]/90 transition-colors"
                      >
                        Edit Profile
                      </button>
                    </div>
                    <div className="px-4 py-3 space-y-2">
                      {profile && (
                        <>
                          <div className="flex items-center gap-2 text-xs text-gray-600">
                            <Phone className="w-3.5 h-3.5 text-gray-400" />
                            <span>{profile.user?.phone || 'Not set'}</span>
                          </div>
                          <div className="flex items-center gap-2 text-xs text-gray-600">
                            <MapPin className="w-3.5 h-3.5 text-gray-400" />
                            <span>{[profile.village, profile.district, profile.state].filter(Boolean).join(', ') || 'Not set'}</span>
                          </div>
                          {profile.pincode && (
                            <div className="flex items-center gap-2 text-xs text-gray-600">
                              <span className="text-gray-400 font-mono text-[10px] font-semibold">PIN</span>
                              <span>{profile.pincode}</span>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                    <div className="py-1 border-t border-gray-100">
                      <button
                        onClick={() => { logout(); navigate('/login'); }}
                        className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <LogOut className="w-4 h-4" />
                        Logout
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Mobile: Avatar */}
            <button
              onClick={() => setShowProfile(!showProfile)}
              className="sm:hidden w-9 h-9 rounded-full bg-[#1a4a2e] flex items-center justify-center overflow-hidden"
            >
              {profile?.user?.avatar || user?.avatar ? (
                <img
                  src={profile?.user?.avatar || user?.avatar}
                  alt={`${user?.name || 'Farmer'}'s profile photo`}
                  className="w-full h-full object-cover"
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                />
              ) : (
                <span className="text-sm font-bold text-white">{avatarLetter}</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};

function getWeatherEmoji(icon: WeatherData['icon']): string {
  switch (icon) {
    case 'sun': return '☀️';
    case 'cloud-sun': return '⛅';
    case 'cloud': return '☁️';
    case 'rain': return '🌧️';
    case 'snow': return '❄️';
    case 'lightning': return '⛈️';
    case 'wind': return '💨';
    default: return '☀️';
  }
}

/** Map the backend's Open-Meteo icon names to the header's emoji set. */
function weatherIcon(icon: string): WeatherData['icon'] {
  switch (icon) {
    case 'sun': return 'sun';
    case 'cloud-sun': return 'cloud-sun';
    case 'cloud-fog': case 'cloud-drizzle': case 'cloud': return 'cloud';
    case 'cloud-rain': case 'cloud-rain-wind': case 'cloud-snow': return 'rain';
    case 'cloud-lightning': return 'lightning';
    default: return 'cloud-sun';
  }
}

function getWeatherLabel(code: number): string {
  if (code === 0) return 'Clear';
  if (code <= 3) return 'Partly Cloudy';
  if (code <= 48) return 'Foggy';
  if (code <= 57) return 'Drizzle';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow';
  if (code <= 82) return 'Showers';
  if (code <= 86) return 'Snow Showers';
  return 'Thunderstorm';
}

export default FarmerHeader;
