'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef, Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Header from '@components/common/Header';
import Footer from '@components/common/Footer';
import LoadingSpinner from '@components/common/LoadingSpinner';
import Spinner from '@components/common/Spinner';
import Button from '@components/common/Button';
import SavedParks from '@components/profile/SavedParks';
import VisitedParks from '@components/profile/VisitedParks';
import SavedEvents from '@components/profile/SavedEvents';
import UserTestimonials from '@components/profile/UserTestimonials';
import UserReviews from '@components/profile/UserReviews';
import FavoriteBlogs from '@components/profile/FavoriteBlogs';
import ProfileHero from '@components/profile/ProfileHero';
import ProfileStats from '@components/profile/ProfileStats';
import ProfilePanel from '@components/profile/ProfilePanel';
import ProfileAccountTab from '@components/profile/ProfileAccountTab';
import ProfileSettingsTab from '@components/profile/ProfileSettingsTab';
import ChangePasswordDialog from '@components/profile/ChangePasswordDialog';
import DeleteAccountDialog from '@components/profile/DeleteAccountDialog';
import ParkExploreTabs from '@components/park-details/ParkExploreTabs';
import { Clock, Compass, Heart, MapPin, MessageSquare, Settings, Star, User } from '@components/icons';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useFavorites } from '@hooks/useFavorites';
import { useVisitedParks } from '@hooks/useVisitedParks';
import { useSavedEvents } from '@hooks/useSavedEvents';
import { useUserReviews } from '@hooks/useUserReviews';
import { useWebSocket } from '@hooks/useWebSocket';
import userService from '@/services/userService';
import { getStoredToken } from '@/services/authService';
import { getBestAvatar } from '@utils/avatarGenerator';
import { getApiBaseUrl } from '@/lib/apiBase';
import { logEvent } from '@/utils/analytics';

const ProfilePage = () => {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user, isAuthenticated, userDataLoaded, updateUser } = useAuth();
  const { showToast } = useToast();
  const { subscribe, unsubscribe, subscribeToProfile } = useWebSocket();
  // Track when a save is in-progress to suppress the WebSocket echo toast
  const isSavingRef = useRef(false);
  const suppressProfileEchoUntilRef = useRef(0);
  const pendingSavedAvatarRef = useRef(null);
  const isChangingAvatarRef = useRef(false);
  const isEditingRef = useRef(false);
  const lastLoadTimeRef = useRef(0);
  const profileLoadInFlightRef = useRef(false);
  const userStatsRef = useRef(null);
  const { favorites, removeFavorite, loading: favoritesLoading } = useFavorites();
  const { visitedParks, removeVisited, loading: visitedParksLoading } = useVisitedParks();
  const {
    savedEvents,
    loading: savedEventsLoading,
    unsaveEvent,
    clearAllSavedEvents
  } = useSavedEvents();
  const {
    data: reviewsData,
    isLoading: reviewsLoading,
    error: reviewsError,
    refetch: refetchReviews
  } = useUserReviews();

  // Debug reviews data



  // Test if we can manually call the API
  React.useEffect(() => {
    if (user && !reviewsLoading && !reviewsData && reviewsError) {


    }
  }, [user, reviewsLoading, reviewsData, reviewsError]);

  const markLocalProfileWrite = useCallback(() => {
    suppressProfileEchoUntilRef.current = Date.now() + 8000;
    isSavingRef.current = true;
  }, []);

  const scheduleClearLocalProfileWrite = useCallback(() => {
    setTimeout(() => {
      isSavingRef.current = false;
      pendingSavedAvatarRef.current = null;
    }, 8000);
  }, []);

  const shouldIgnoreProfileWebSocketEcho = useCallback((data) => {
    if (!data) return true;
    if (Date.now() < suppressProfileEchoUntilRef.current) return true;
    if (isSavingRef.current) return true;

    const incomingAvatar = data.avatar ?? null;
    if (
      pendingSavedAvatarRef.current &&
      incomingAvatar &&
      incomingAvatar === pendingSavedAvatarRef.current
    ) {
      return true;
    }

    const local = profileDataRef.current;
    if (!local) return false;

    if (incomingAvatar != null && incomingAvatar !== local.avatar) return false;
    if (data.firstName != null && data.firstName !== local.firstName) return false;
    if (data.lastName != null && data.lastName !== local.lastName) return false;

    return incomingAvatar != null || data.firstName != null || data.lastName != null;
  }, []);

  // Setup WebSocket real-time sync for profile updates
  useEffect(() => {
    if (!user) return;

    subscribeToProfile();

    const handleProfileUpdated = (data) => {
      const myId = String(user._id ?? user.id ?? '');
      const incomingId = String(data?.userId ?? '');
      if (!myId || incomingId !== myId) return;

      if (shouldIgnoreProfileWebSocketEcho(data)) return;

      updateUser({
        avatar: data.avatar,
        firstName: data.firstName,
        lastName: data.lastName,
        name: data.name,
      });

      setProfileData((prev) => ({
        ...prev,
        avatar: data.avatar ?? prev.avatar,
        firstName: data.firstName ?? prev.firstName,
        lastName: data.lastName ?? prev.lastName,
        avatarVersion: Date.now(),
      }));

      showToast('Profile updated from another device', 'info');
    };

    subscribe('profileUpdated', handleProfileUpdated);

    return () => {
      unsubscribe('profileUpdated', handleProfileUpdated);
    };
  }, [
    user,
    subscribe,
    unsubscribe,
    subscribeToProfile,
    updateUser,
    showToast,
    shouldIgnoreProfileWebSocketEcho,
  ]);
  const [isEditing, setIsEditing] = useState(false);
  const [isChangingAvatar, setIsChangingAvatar] = useState(false);
  const [isSavingAvatar, setIsSavingAvatar] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState(null);
  const [avatarPreviewVersion, setAvatarPreviewVersion] = useState(0);
  const [originalAvatar, setOriginalAvatar] = useState(null);
  const [loading, setLoading] = useState(true);
  const [lastLoadTime, setLastLoadTime] = useState(0);
  const [lastStatsLoadTime, setLastStatsLoadTime] = useState(0);
  const [lastEmailLoadTime, setLastEmailLoadTime] = useState(0);
  // userStats is now computed with useMemo below (removed useState)

    const [profileData, setProfileData] = useState({
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      bio: '',
      website: '',
      location: '',
      avatar: getBestAvatar(user, {}, 'travel'),
      avatarVersion: Date.now() // Force image reload when avatar changes
    });
  const profileDataRef = useRef(profileData);
  const profileLoadedOnceRef = useRef(false);

  useEffect(() => {
    profileDataRef.current = profileData;
  }, [profileData]);

  useEffect(() => {
    isChangingAvatarRef.current = isChangingAvatar;
  }, [isChangingAvatar]);

  useEffect(() => {
    isEditingRef.current = isEditing;
  }, [isEditing]);

  const [preferences, setPreferences] = useState({
    emailNotifications: true
  });

  // Email preferences API states
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [emailMessage, setEmailMessage] = useState('');

  // Privacy & Security states
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [passwordErrors, setPasswordErrors] = useState({});
  const [deleteForm, setDeleteForm] = useState({
    password: '',
    confirmation: ''
  });
  const [privacyLoading, setPrivacyLoading] = useState(false);
  const [privacyError, setPrivacyError] = useState('');
  const [privacyMessage, setPrivacyMessage] = useState('');

  // Force re-render key for debugging
  const [renderKey, setRenderKey] = useState(0);
  const [favoriteBlogsCount, setFavoriteBlogsCount] = useState(0);
  const [favoritesSubTab, setFavoritesSubTab] = useState('parks');

  const DEFAULT_PROFILE_TAB = 'account';

  const tabs = useMemo(() => [
    { id: 'account', label: 'Account', icon: User, iconColor: 'var(--icon-nature)' },
    { id: 'favorites', label: 'Favorites', icon: Heart, iconColor: 'var(--error)' },
    { id: 'adventures', label: 'Visited Parks', icon: Compass, iconColor: 'var(--icon-discovery)' },
    { id: 'reviews', label: 'My Reviews', icon: Star, iconColor: 'var(--icon-travel)' },
    { id: 'testimonials', label: 'Testimonials', icon: MessageSquare, iconColor: 'var(--icon-event)' },
    { id: 'settings', label: 'Settings', icon: Settings, iconColor: 'var(--icon-water)' }
  ], []);
  const validTabIds = useMemo(() => tabs.map((tab) => tab.id), [tabs]);
  const activeTab = useMemo(() => {
    const requestedTab = searchParams.get('tab');
    if (requestedTab === 'profile') return DEFAULT_PROFILE_TAB;
    if (!searchParams.has('tab')) return DEFAULT_PROFILE_TAB;
    if (!requestedTab || !validTabIds.includes(requestedTab)) return DEFAULT_PROFILE_TAB;
    return requestedTab;
  }, [searchParams, validTabIds]);

  // Keep URL in sync so Account is the default (/profile → /profile?tab=account)
  useEffect(() => {
    const requestedTab = searchParams.get('tab');
    const needsCanonicalTab =
      !searchParams.has('tab') ||
      requestedTab === 'profile' ||
      (requestedTab && !validTabIds.includes(requestedTab));

    if (!needsCanonicalTab) return;

    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.set('tab', DEFAULT_PROFILE_TAB);
    router.replace(`${pathname}?${nextParams.toString()}`, { scroll: false });
  }, [pathname, router, searchParams, validTabIds]);

  // Debug favoriteBlogsCount changes
  useEffect(() => {
    console.log('[ProfilePage] 🔍 favoriteBlogsCount changed to:', favoriteBlogsCount);
  }, [favoriteBlogsCount]);

  // Helper function to clear error states when switching tabs
  const clearErrorStates = () => {
    setEmailError('');
    setPrivacyError('');
  };

  const closeChangePasswordModal = useCallback(() => {
    setShowChangePasswordModal(false);
    setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    setPasswordErrors({});
    setPrivacyError('');
  }, []);

  const closeDeleteAccountModal = useCallback(() => {
    setShowDeleteAccountModal(false);
    setDeleteForm({ password: '', confirmation: '' });
    setPrivacyError('');
  }, []);

  // Debug logging for favorites (can be removed after testing)
  // Force re-render when favorites change
  useEffect(() => {
    if (favorites.length > 0) {

      setRenderKey(prev => prev + 1);
    }
  }, [favorites.length]);

  // Calculate total days since account creation (matches server logic) - Memoized for performance
  const calculateTotalDays = useCallback((user) => {
    if (!user || !user.createdAt) {
      return 0;
    }
    const accountCreatedDate = new Date(user.createdAt);
    const currentDate = new Date();

    // Use same calculation as server: Math.ceil with milliseconds difference
    const daysSinceAccountCreation = Math.ceil((currentDate.getTime() - accountCreatedDate.getTime()) / (1000 * 60 * 60 * 24));
    return Math.max(0, daysSinceAccountCreation);
  }, []); // No dependencies - pure calculation


  // Memoized userStats calculation - Prevents unnecessary recalculations (Performance optimization)
  const userStats = useMemo(() => {
    const totalFavorites = favorites.length + favoriteBlogsCount + savedEvents.length;

    // Debug logging for favorites count
    console.log('[ProfilePage] 🔍 Favorites breakdown:');
    console.log('[ProfilePage] 🔍 - Parks favorites:', favorites.length);
    console.log('[ProfilePage] 🔍 - Blog favorites:', favoriteBlogsCount);
    console.log('[ProfilePage] 🔍 - Event favorites:', savedEvents.length);
    console.log('[ProfilePage] 🔍 - Total favorites:', totalFavorites);
    console.log('[ProfilePage] 🔍 - Favorites data:', favorites);
    console.log('[ProfilePage] 🔍 - Saved events data:', savedEvents);

    // Check for duplicates in favorites
    const parkCodes = favorites.map(f => f.parkCode);
    const uniqueParkCodes = [...new Set(parkCodes)];
    if (parkCodes.length !== uniqueParkCodes.length) {
      console.warn('[ProfilePage] ⚠️ Duplicate park codes found in favorites!', {
        total: parkCodes.length,
        unique: uniqueParkCodes.length,
        duplicates: parkCodes.length - uniqueParkCodes.length
      });
    }

    // Check for duplicates in saved events
    const eventIds = savedEvents.map(e => e.id);
    const uniqueEventIds = [...new Set(eventIds)];
    if (eventIds.length !== uniqueEventIds.length) {
      console.warn('[ProfilePage] ⚠️ Duplicate event IDs found in saved events!', {
        total: eventIds.length,
        unique: uniqueEventIds.length,
        duplicates: eventIds.length - uniqueEventIds.length
      });
    }

    // Handle different possible data structures for reviews
    let reviewsCount = 0;
    if (reviewsData) {
      if (Array.isArray(reviewsData)) {
        reviewsCount = reviewsData.length;
      } else if (reviewsData.data && Array.isArray(reviewsData.data)) {
        reviewsCount = reviewsData.data.length;
      } else if (reviewsData.reviews && Array.isArray(reviewsData.reviews)) {
        reviewsCount = reviewsData.reviews.length;
      }
    }

    // Calculate totalDays if we have createdAt, regardless of userDataLoaded status
    // This allows showing days immediately if stored user has createdAt, or after server validation
    const totalDays = user?.createdAt ? calculateTotalDays(user) : 0;

    const stats = {
      parksVisited: visitedParks.length,
      favorites: totalFavorites,
      reviews: reviewsCount || 0, // Ensure it's never undefined
      totalDays: totalDays
    };

    console.log('[ProfilePage] 🔄 Stats recalculated:', stats);
    console.log('[ProfilePage] 🔄 User createdAt:', user?.createdAt);
    console.log('[ProfilePage] 🔄 UserDataLoaded:', userDataLoaded);
    console.log('[ProfilePage] 🔄 TotalDays calculated:', totalDays);

    return stats;
  }, [favorites, favoriteBlogsCount, savedEvents, visitedParks.length, reviewsData, user, userDataLoaded, calculateTotalDays]);

  useEffect(() => {
    userStatsRef.current = userStats;
  }, [userStats]);

  const heroProfileData = useMemo(() => {
    if (!isChangingAvatar || avatarPreview == null) {
      return profileData;
    }
    return {
      ...profileData,
      avatar: avatarPreview,
      avatarVersion: avatarPreviewVersion,
    };
  }, [profileData, isChangingAvatar, avatarPreview, avatarPreviewVersion]);

  // Memoized stats array - Only recalculates when userStats or reviewsLoading changes
  const stats = useMemo(() => {
    const statsArray = [
      { label: 'Parks Visited', value: userStats.parksVisited, icon: MapPin, iconColor: 'var(--icon-nature)' },
      { label: 'Favorites', value: userStats.favorites, icon: Heart, iconColor: 'var(--error)' },
      {
        label: 'Reviews',
        value: reviewsLoading ? '...' : (userStats.reviews ?? 0),
        icon: Star,
        iconColor: 'var(--icon-travel)',
        loading: reviewsLoading
      },
      {
        label: 'Total Days',
        value: !user?.createdAt ? '...' : userStats.totalDays,
        icon: Clock,
        iconColor: 'var(--icon-discovery)',
        loading: !user?.createdAt
      }
    ];

    console.log('[ProfilePage] 📊 Stats array updated:', statsArray);

    return statsArray;
  }, [userStats, reviewsLoading, user?.createdAt]);

  // Debug stats array



  const loadProfileData = useCallback(async (force = false) => {
    if (isEditingRef.current && !force) return;
    if (isChangingAvatarRef.current && !force) return;

    const now = Date.now();
    if (!force && now - lastLoadTimeRef.current < 5000) {
      return;
    }
    if (profileLoadInFlightRef.current && !force) {
      return;
    }

    const showFullPageLoader = !profileLoadedOnceRef.current;
    profileLoadInFlightRef.current = true;
    lastLoadTimeRef.current = now;
    setLastLoadTime(now);

    try {
      if (showFullPageLoader) {
        setLoading(true);
      }

      const userProfile = await userService.getProfile();

      if (isChangingAvatarRef.current && !force) {
        return;
      }

      const updatedUserData = {
        ...userProfile,
        email: userProfile.email || user?.email,
      };
      const stats = userStatsRef.current || {};

      setProfileData((prev) => ({
        firstName: userProfile.firstName || user?.name?.split(' ')[0] || '',
        lastName: userProfile.lastName || user?.name?.split(' ').slice(1).join(' ') || '',
        email: userProfile.email || user?.email || '',
        phone: userProfile.phone || '',
        bio: userProfile.bio || '',
        website: userProfile.website || '',
        location: userProfile.location || '',
        avatar: userProfile.avatar || prev.avatar || getBestAvatar(updatedUserData, stats, 'travel'),
        avatarVersion: Date.now(),
      }));
      profileLoadedOnceRef.current = true;
    } catch (error) {
      console.error('Error loading profile data:', error);

      if (error.response?.status === 429) {
        const rateLimitNow = Date.now();
        if (rateLimitNow - lastLoadTimeRef.current > 10000) {
          showToast('Too many requests. Please wait a moment and try again.', 'warning');
          lastLoadTimeRef.current = rateLimitNow;
          setLastLoadTime(rateLimitNow);
        }
        return;
      }

      if (isChangingAvatarRef.current && !force) {
        return;
      }

      const stats = userStatsRef.current || {};
      setProfileData((prev) => ({
        firstName: user?.name?.split(' ')[0] || '',
        lastName: user?.name?.split(' ').slice(1).join(' ') || '',
        email: user?.email || '',
        phone: '',
        bio: '',
        website: '',
        location: '',
        avatar: user?.avatar || prev.avatar || getBestAvatar(user, stats, 'travel'),
        avatarVersion: Date.now(),
      }));
      showToast('Failed to load profile data', 'error');
      profileLoadedOnceRef.current = true;
    } finally {
      profileLoadInFlightRef.current = false;
      if (showFullPageLoader) {
        setLoading(false);
      }
    }
  }, [showToast, user]);

  useEffect(() => {
    if (!userDataLoaded) return;

    if (!isAuthenticated) {
      router.push('/login');
      return;
    }

    loadProfileData();
  }, [isAuthenticated, userDataLoaded, loadProfileData, router]);

  const loadUserStats = async () => {
    // Debounce: Don't make API calls more than once every 5 seconds
    const now = Date.now();
    if (now - lastStatsLoadTime < 5000) {
      return;
    }

    try {
      setLastStatsLoadTime(now);

      // NOTE: Stats are now computed automatically via useMemo based on local data
      // No need to fetch from server or update state
      // The useMemo will recalculate whenever favorites, visitedParks, etc. change
      console.log('[ProfilePage] Stats auto-calculated via useMemo');

      // Override totalDays with client calculation to ensure consistency
      // Calculate if user has createdAt, regardless of userDataLoaded status
      const clientCalculatedDays = user?.createdAt ? calculateTotalDays(user) : 0;

      // Update avatar based on new stats
      const updatedUserData = {
        ...user,
        email: user?.email
      };

      if (isChangingAvatarRef.current) return;
    } catch (error) {
      console.error('Error loading user stats:', error);

      // Handle rate limiting gracefully
      if (error.response?.status === 429) {
        // Only show toast if we haven't shown one recently
        const now = Date.now();
        if (now - lastStatsLoadTime > 10000) { // 10 seconds
          showToast('Too many requests. Please wait a moment and try again.', 'warning');
          setLastStatsLoadTime(now);
        }
        return;
      }

      // NOTE: No need to set fallback stats - useMemo already computes stats from local data
      // The userStats memoized value will automatically use favorites.length, visitedParks.length, etc.
      console.log('[ProfilePage] Error loading stats, useMemo will use local data automatically');
    }
  };

  // Email preferences API functions with retry logic
  const loadEmailPreferences = useCallback(async (retryCount = 0, maxRetries = 3) => {
    if (!user?.email) return;

    try {

      const response = await fetch(`${getApiBaseUrl()}/email/preferences/${user.email}`, {
        headers: {
          'Authorization': `Bearer ${getStoredToken()}`
        }
      });

      if (response.status === 429) {
        if (retryCount < maxRetries) {
          // Exponential backoff: wait 2^retryCount seconds (2, 4, 8 seconds)
          const delay = Math.pow(2, retryCount) * 1000;
          console.warn(`Rate limited - retrying in ${delay/1000} seconds (attempt ${retryCount + 1}/${maxRetries + 1})`);

          setTimeout(() => {
            loadEmailPreferences(retryCount + 1, maxRetries);
          }, delay);

          setEmailError(`Rate limited - retrying in ${delay/1000} seconds...`);
        } else {
          console.warn('Rate limited - max retries reached');
          setEmailError('Too many requests, please try again later.');
        }
        return;
      }

      // Check if response is JSON
      const contentType = response.headers.get('content-type');
      if (!contentType || !contentType.includes('application/json')) {
        console.error('Received non-JSON response:', contentType);
        setEmailError('Email preferences service is temporarily unavailable');
        return;
      }

      const data = await response.json();

      if (data.success) {
        const newPreferences = { emailNotifications: data.data.emailNotifications };
        setPreferences(newPreferences);
        setEmailError(''); // Clear any previous errors


      } else {
        console.error('Failed to load email preferences:', data.error);
        setEmailError(data.error || 'Failed to load email preferences');
      }
    } catch (error) {
      console.error('Error loading email preferences:', error);
      if (error.message.includes('429') || error.message.includes('Too Many Requests')) {
        if (retryCount < maxRetries) {
          const delay = Math.pow(2, retryCount) * 1000;
          console.warn(`Network error - retrying in ${delay/1000} seconds (attempt ${retryCount + 1}/${maxRetries + 1})`);

          setTimeout(() => {
            loadEmailPreferences(retryCount + 1, maxRetries);
          }, delay);

          setEmailError(`Network error - retrying in ${delay/1000} seconds...`);
        } else {
          setEmailError('Too many requests, please try again later.');
        }
      } else {
        setEmailError('Failed to load email preferences');
      }
    }
  }, [user?.email]);

  // Load email preferences when user is available (with debounce)
  useEffect(() => {
    if (user?.email) {
      setEmailError('');

      const now = Date.now();
      if (now - lastEmailLoadTime < 2000) {
        return;
      }
      setLastEmailLoadTime(now);
      loadEmailPreferences();
    }
  }, [user?.email, lastEmailLoadTime, loadEmailPreferences]);

  const saveEmailPreferences = async (newValue, retryCount = 0, maxRetries = 3) => {
    if (!user?.email) return;

    try {
      setEmailLoading(true);
      setEmailError('');
      setEmailMessage('');


      const response = await fetch(`${getApiBaseUrl()}/email/preferences/${user.email}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${getStoredToken()}`
        },
        body: JSON.stringify({ emailNotifications: newValue })
      });

      if (response.status === 429) {
        if (retryCount < maxRetries) {
          const delay = Math.pow(2, retryCount) * 1000;
          console.warn(`Rate limited while saving - retrying in ${delay/1000} seconds (attempt ${retryCount + 1}/${maxRetries + 1})`);

          setTimeout(() => {
            saveEmailPreferences(newValue, retryCount + 1, maxRetries);
          }, delay);

          setEmailError(`Rate limited - retrying in ${delay/1000} seconds...`);
          showToast(`Rate limited - retrying in ${delay/1000} seconds...`, 'warning');
        } else {
          setEmailError('Too many requests, please try again later.');
          showToast('Too many requests, please try again later.', 'error');
          console.warn('Rate limited while saving email preferences - max retries reached');
        }
        return;
      }

      // Check if response is JSON
      const contentType = response.headers.get('content-type');
      if (!contentType || !contentType.includes('application/json')) {
        console.error('Received non-JSON response while saving:', contentType);
        setEmailError('Email preferences service is temporarily unavailable');
        showToast('Email service temporarily unavailable', 'error');
        return;
      }

      const data = await response.json();

      if (data.success) {
        setPreferences({ emailNotifications: newValue });
        setEmailMessage('Email preferences saved successfully!');
        showToast('Email preferences updated', 'success');

        // Clear success message after 3 seconds
        setTimeout(() => setEmailMessage(''), 3000);
      } else {
        setEmailError(data.error || 'Failed to save preferences');
        showToast('Failed to save email preferences', 'error');
        console.error('Failed to save email preferences:', data.error);
      }
    } catch (error) {
      if (error.message.includes('429') || error.message.includes('Too Many Requests')) {
        if (retryCount < maxRetries) {
          const delay = Math.pow(2, retryCount) * 1000;
          console.warn(`Network error while saving - retrying in ${delay/1000} seconds (attempt ${retryCount + 1}/${maxRetries + 1})`);

          setTimeout(() => {
            saveEmailPreferences(newValue, retryCount + 1, maxRetries);
          }, delay);

          setEmailError(`Network error - retrying in ${delay/1000} seconds...`);
          showToast(`Network error - retrying in ${delay/1000} seconds...`, 'warning');
        } else {
          setEmailError('Too many requests, please try again later.');
          showToast('Too many requests, please try again later.', 'error');
        }
      } else {
        setEmailError('Network error. Please try again.');
        showToast('Network error. Please try again.', 'error');
      }
      console.error('Error saving email preferences:', error);
    } finally {
      setEmailLoading(false);
    }
  };

  // Privacy & Security functions
  const handleChangePassword = async () => {
    try {
      setPrivacyLoading(true);
      setPrivacyError('');
      setPrivacyMessage('');
      const newErrors = {};

      // Validate form
      if (!passwordForm.currentPassword) {
        newErrors.currentPassword = 'Current password is required';
      }

      if (!passwordForm.newPassword) {
        newErrors.newPassword = 'New password is required';
      } else if (passwordForm.newPassword.length < 8) {
        newErrors.newPassword = 'Password must be at least 8 characters';
      }

      if (!passwordForm.confirmPassword) {
        newErrors.confirmPassword = 'Please confirm your new password';
      } else if (passwordForm.newPassword !== passwordForm.confirmPassword) {
        newErrors.confirmPassword = 'Passwords do not match';
      }

      if (Object.keys(newErrors).length > 0) {
        setPasswordErrors(newErrors);
        setPrivacyError('Please fix the errors below');
        return;
      }

      const response = await fetch(`${getApiBaseUrl()}/user/change-password`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${getStoredToken()}`
        },
        body: JSON.stringify({
          currentPassword: passwordForm.currentPassword,
          newPassword: passwordForm.newPassword
        })
      });

      const data = await response.json();

      if (data.success) {
        logEvent('Profile', 'change_password', 'success');
        setPrivacyMessage('Password changed successfully!');
        setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
        setPasswordErrors({});
        setShowChangePasswordModal(false);
        showToast('Password updated successfully', 'success');

        // Clear success message after 3 seconds
        setTimeout(() => setPrivacyMessage(''), 3000);
      } else {
        setPrivacyError(data.error || 'Failed to change password');
      }
    } catch (error) {
      setPrivacyError('Network error. Please try again.');
      console.error('Error changing password:', error);
    } finally {
      setPrivacyLoading(false);
    }
  };

  // Handle password field changes
  const handlePasswordFieldChange = (field, value) => {
    setPasswordForm({ ...passwordForm, [field]: value });
    // Clear error for this field
    if (passwordErrors[field]) {
      setPasswordErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  const handleDownloadData = async () => {
    try {
      setPrivacyLoading(true);
      setPrivacyError('');

      const response = await fetch(`${getApiBaseUrl()}/user/data/download`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${getStoredToken()}`
        }
      });

      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.style.display = 'none';
        a.href = url;

        // Get filename from response headers or use default
        const contentDisposition = response.headers.get('Content-Disposition');
        const filename = contentDisposition
          ? contentDisposition.split('filename=')[1]?.replace(/"/g, '')
          : `trailverse_user_data_${new Date().toISOString().split('T')[0]}.json`;

        a.download = filename;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);

        showToast('Your data has been downloaded', 'success');
      } else {
        const data = await response.json();
        setPrivacyError(data.error || 'Failed to download data');
      }
    } catch (error) {
      setPrivacyError('Network error. Please try again.');
      console.error('Error downloading data:', error);
    } finally {
      setPrivacyLoading(false);
    }
  };

  const handleDeleteAccount = async () => {
    try {
      setPrivacyLoading(true);
      setPrivacyError('');

      // Validate form
      if (!deleteForm.password || !deleteForm.confirmation) {
        setPrivacyError('Please fill in all fields');
        return;
      }

      if (deleteForm.confirmation !== 'DELETE') {
        setPrivacyError('Please type "DELETE" to confirm');
        return;
      }

      const response = await fetch(`${getApiBaseUrl()}/user/delete-account`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${getStoredToken()}`
        },
        body: JSON.stringify({
          password: deleteForm.password,
          confirmation: deleteForm.confirmation
        })
      });

      const data = await response.json();

      if (data.success) {
        logEvent('Profile', 'delete_account', 'confirmed');
        showToast('Account deleted successfully', 'success');
        // Clear local storage and redirect to home
        localStorage.clear();
        router.push('/');
      } else {
        setPrivacyError(data.error || 'Failed to delete account');
      }
    } catch (error) {
      setPrivacyError('Network error. Please try again.');
      console.error('Error deleting account:', error);
    } finally {
      setPrivacyLoading(false);
    }
  };

  const handleSaveProfile = useCallback(async () => {
    try {
      setLoading(true);
      markLocalProfileWrite();

      // Prepare profile data for API
    const updateData = {
      firstName: profileData.firstName,
      lastName: profileData.lastName,
      email: profileData.email,
      phone: profileData.phone,
      website: profileData.website,
      bio: profileData.bio,
      location: profileData.location,
      avatar: profileData.avatar
    };

      // Update profile in database
      const updatedProfile = await userService.updateProfile(updateData);

      // Update AuthContext with the new user data
      updateUser(updatedProfile);

      // Update local state with server response
      setProfileData(prev => ({
        ...prev,
        ...updatedProfile,
        avatar: updatedProfile.avatar || prev.avatar, // Keep the user's selected avatar
        avatarVersion: Date.now() // Force image reload after save
      }));

      // Note: Stats are auto-updated by the useMemo watching favorites/blogs/events
      // No need to call loadUserStats() here

      setIsEditing(false);
      logEvent('Profile', 'save_changes', 'success');
      showToast('Profile updated successfully!', 'success');
    } catch (error) {
      console.error('Error updating profile:', error);
      logEvent('Profile', 'save_changes', 'failed');
      showToast('Failed to update profile. Please try again.', 'error');
    } finally {
      setLoading(false);
      scheduleClearLocalProfileWrite();
    }
  }, [profileData, updateUser, showToast, markLocalProfileWrite, scheduleClearLocalProfileWrite]);

  const handleCancelEdit = useCallback(() => {
    setIsEditing(false);
    // Reload profile data from server to discard unsaved edits
    loadProfileData(true);
  }, [loadProfileData]);

  const handleTabChange = useCallback((tabId) => {
    if (activeTab === tabId) return;
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.set('tab', tabId);
    router.replace(`${pathname}?${nextParams.toString()}`, { scroll: false });
    setIsEditing(false);
    clearErrorStates();
  }, [activeTab, pathname, router, searchParams]);

  const handleTabKeyDown = useCallback((event) => {
    const currentIndex = activeTab ? tabs.findIndex((tab) => tab.id === activeTab) : -1;

    if (currentIndex === -1) {
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown' || event.key === 'Home') {
        event.preventDefault();
        handleTabChange(tabs[0].id);
      } else if (event.key === 'End') {
        event.preventDefault();
        handleTabChange(tabs[tabs.length - 1].id);
      }
      return;
    }

    let nextIndex = currentIndex;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % tabs.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = tabs.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    handleTabChange(tabs[nextIndex].id);
  }, [activeTab, handleTabChange, tabs]);

  // Avatar change handlers (memoized)
  const handleChangeAvatarStart = useCallback(() => {
    isChangingAvatarRef.current = true;
    setOriginalAvatar(profileData.avatar);
    setAvatarPreview(profileData.avatar);
    setAvatarPreviewVersion(profileData.avatarVersion);
    setIsChangingAvatar(true);
  }, [profileData.avatar, profileData.avatarVersion]);

  const handleCancelAvatarChange = useCallback(() => {
    if (isSavingAvatar) return;
    isChangingAvatarRef.current = false;
    setAvatarPreview(null);
    setIsChangingAvatar(false);
    setOriginalAvatar(null);
  }, [isSavingAvatar]);

  const handleAvatarChange = useCallback((newAvatar) => {
    setAvatarPreview(newAvatar);
    setAvatarPreviewVersion(Date.now());
  }, []);

  const handleSaveAvatar = useCallback(async () => {
    if (isSavingAvatar) return;
    const avatarToSave = avatarPreview ?? profileDataRef.current.avatar;
    if (!avatarToSave) {
      showToast('Choose a profile photo first.', 'warning');
      return;
    }
    setIsSavingAvatar(true);
    pendingSavedAvatarRef.current = avatarToSave;
    markLocalProfileWrite();
    try {
      const updateData = { avatar: avatarToSave };
      const updatedProfile = await userService.updateProfile(updateData);
      const savedAvatar = updatedProfile.avatar || avatarToSave;
      pendingSavedAvatarRef.current = savedAvatar;
      updateUser({ avatar: savedAvatar });
      setProfileData((prev) => {
        const next = {
          ...prev,
          avatar: savedAvatar,
          avatarVersion: Date.now(),
        };
        profileDataRef.current = next;
        return next;
      });
      setAvatarPreview(null);
      isChangingAvatarRef.current = false;
      setIsChangingAvatar(false);
      setOriginalAvatar(null);
      showToast('Profile photo saved.', 'success');
    } catch (error) {
      console.error('Error saving avatar:', error);
      pendingSavedAvatarRef.current = null;
      isSavingRef.current = false;
      suppressProfileEchoUntilRef.current = 0;
      showToast('Failed to save profile photo. Please try again.', 'error');
    } finally {
      setIsSavingAvatar(false);
      scheduleClearLocalProfileWrite();
    }
  }, [
    avatarPreview,
    updateUser,
    showToast,
    isSavingAvatar,
    markLocalProfileWrite,
    scheduleClearLocalProfileWrite,
  ]);

  // Memoized handler functions - Prevents unnecessary re-creation (Performance optimization)
  const handleRemoveFavorite = useCallback(async (parkCode) => {
    try {
      await removeFavorite(parkCode);
      showToast('Removed from favorites', 'success');
    } catch (error) {
      showToast('Error removing favorite', 'error');
      console.error('Error removing favorite:', error);
    }
  }, [removeFavorite, showToast]);



  if (loading) {
    return (
      <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
        <Header />
        <div className="flex items-center justify-center h-96">
          <LoadingSpinner size="lg" />
        </div>
      </div>
    );
  }

  return (
    <div className="public-account-page flex min-h-screen flex-col" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <Header />

      <main className="public-shell shell-read flex-1">
        <ProfileHero
          profileData={heroProfileData}
          isChangingAvatar={isChangingAvatar}
          isSavingAvatar={isSavingAvatar}
          onChangeAvatarStart={handleChangeAvatarStart}
          onCancelAvatarChange={handleCancelAvatarChange}
          onSaveAvatar={handleSaveAvatar}
          onAvatarChange={handleAvatarChange}
          user={user}
        />

        <ProfileStats stats={stats} />

        <div className="profile-body">
          <ParkExploreTabs
            tabs={tabs}
            activeTab={activeTab}
            onTabChange={handleTabChange}
            sectionLabel="Your profile"
            ariaLabel="Profile sections"
            className="profile-tabs"
            gridClassName="profile-tabs__row"
            showParkBadges={false}
            onKeyDown={handleTabKeyDown}
            getTabId={(tab) => `profile-tab-${tab.id}`}
            getAriaControls={(tab) => `profile-panel-${tab.id}`}
          />

          {activeTab === 'account' && (
            <ProfileAccountTab
              profileData={profileData}
              isEditing={isEditing}
              onChange={(name, value) => setProfileData(prev => ({ ...prev, [name]: value }))}
              onEdit={() => setIsEditing(true)}
              onCancel={handleCancelEdit}
              onSave={handleSaveProfile}
            />
          )}

          {activeTab === 'favorites' && (
            <ProfilePanel
              tab="favorites"
              title="Favorites"
              description="Your saved parks, blogs, and events in one place"
            >
              <div className="mb-8 flex flex-wrap gap-2">
                {[
                  { id: 'parks', label: 'Parks', count: favorites.length },
                  { id: 'blogs', label: 'Blogs', count: favoriteBlogsCount },
                  { id: 'events', label: 'Events', count: savedEvents.length },
                ].map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    aria-pressed={favoritesSubTab === sub.id}
                    onClick={() => setFavoritesSubTab(sub.id)}
                    className="tv-chip"
                  >
                    {sub.label}
                    {sub.count > 0 && <span className="opacity-70">{sub.count}</span>}
                  </button>
                ))}
              </div>

              {favoritesSubTab === 'parks' && (favoritesLoading ? (
                <p className="profile-wait"><Spinner size={24} />Loading your favorite parks...</p>
              ) : (
                <SavedParks
                  key={`favorites-${favorites.length}-${renderKey}`}
                  savedParks={favorites}
                  onRemove={handleRemoveFavorite}
                />
              ))}

              {favoritesSubTab === 'blogs' && <FavoriteBlogs onCountChange={setFavoriteBlogsCount} />}

              {favoritesSubTab === 'events' && (
                <SavedEvents
                  savedEvents={savedEvents}
                  loading={savedEventsLoading}
                  onRemove={unsaveEvent}
                  onClearAll={clearAllSavedEvents}
                />
              )}
            </ProfilePanel>
          )}

          {activeTab === 'adventures' && (
            <ProfilePanel
              tab="adventures"
              title="Visited Parks"
              description="Track your visited parks and experiences in one place"
            >
              {visitedParksLoading ? (
                <p className="profile-wait"><Spinner size={24} />Loading your visited parks...</p>
              ) : (
                <VisitedParks
                  key={`visited-${visitedParks.length}-${renderKey}`}
                  visitedParks={visitedParks}
                  onRemove={removeVisited}
                />
              )}
            </ProfilePanel>
          )}

          {activeTab === 'reviews' && (
            <ProfilePanel
              tab="reviews"
              title="My Reviews"
              description="Share your experiences and help other explorers discover amazing parks"
            >
              <UserReviews
                reviews={Array.isArray(reviewsData?.data) ? reviewsData.data : []}
                isLoading={reviewsLoading}
                error={reviewsError}
                onRefresh={refetchReviews}
              />
            </ProfilePanel>
          )}

          {activeTab === 'testimonials' && (
            <ProfilePanel
              tab="testimonials"
              title="Testimonials"
              description="Share your experiences and help other explorers"
              actions={(
                <Button
                  onClick={() => {
                    // Trigger the testimonial form in UserTestimonials component
                    window.dispatchEvent(new CustomEvent('openTestimonialForm'));
                  }}
                  variant="success"
                  size="md"
                >
                  Submit Testimonial
                </Button>
              )}
            >
              <UserTestimonials />
            </ProfilePanel>
          )}

          {activeTab === 'settings' && (
            <ProfileSettingsTab
              preferences={preferences}
              email={{ error: emailError, message: emailMessage, loading: emailLoading }}
              onToggle={(id, value) => {
                setPreferences({ ...preferences, [id]: value });
                saveEmailPreferences(value);
              }}
              onUnsubscribe={() => {
                if (window.confirm('Are you sure you want to unsubscribe from all TrailVerse emails?')) {
                  setPreferences({ ...preferences, emailNotifications: false });
                  saveEmailPreferences(false);
                }
              }}
              onRetryEmail={() => {
                setEmailError('');
                if (user?.email) loadEmailPreferences();
              }}
              onDismissEmailError={() => setEmailError('')}
              privacy={{ error: privacyError, message: privacyMessage, loading: privacyLoading }}
              onChangePassword={() => setShowChangePasswordModal(true)}
              onDownloadData={handleDownloadData}
              onDeleteAccount={() => setShowDeleteAccountModal(true)}
            />
          )}
        </div>
      </main>

      <Footer />

      {showChangePasswordModal && (
        <ChangePasswordDialog
          form={passwordForm}
          errors={passwordErrors}
          error={privacyError}
          loading={privacyLoading}
          onChange={handlePasswordFieldChange}
          onSubmit={handleChangePassword}
          onClose={closeChangePasswordModal}
        />
      )}

      {showDeleteAccountModal && (
        <DeleteAccountDialog
          form={deleteForm}
          error={privacyError}
          loading={privacyLoading}
          onChange={setDeleteForm}
          onSubmit={handleDeleteAccount}
          onClose={closeDeleteAccountModal}
        />
      )}
    </div>
  );
};

export default function ProfilePageWrapper() {
  return (
    <Suspense>
      <ProfilePage />
    </Suspense>
  );
}
