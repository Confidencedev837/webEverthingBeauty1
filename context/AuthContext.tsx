import React, { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { User, UserRole, VerificationStatus } from '../types';
import { mapVerificationStatus, uploadMedia } from '../services/supabaseService';
import { compressImageForUpload } from '../services/imageOptimizer';
import { humanizeError } from '../services/errorFormatter';
import { getPublicAppOrigin, CURRENT_TERMS_VERSION } from '../constants';

interface AuthContextType {
  user: any | null;
  currentUser: User | null;
  role: UserRole;
  profile: any | null;
  loading: boolean;
  bannedNotice: { reason: string } | null;
  clearBannedNotice: () => void;
  signIn: (email: string, password: string) => Promise<{ success: boolean; error?: string; role?: UserRole }>;
  signInWithGoogle: (roleIntent?: 'customer' | 'agent' | null) => Promise<{ success: boolean; error?: string }>;
  signInWithGoogleIdToken: (credential: string, roleIntent?: 'customer' | 'agent' | null) => Promise<{ success: boolean; error?: string; role?: UserRole }>;
  signUp: (email: string, password: string, profileData: {
    fullName: string;
    userType: 'customer' | 'agent';
    phone?: string;
    location?: string;
    specialization?: string;
    yearsExp?: number;
    serviceType?: string;
    bio?: string;
    dateOfBirth?: string;
    avatarFile?: File | null;
    bannerFile?: File | null;
  }) => Promise<{ success: boolean; error?: string; role?: UserRole }>;
  completeProfile: (profileData: {
    fullName: string;
    userType: 'customer' | 'agent';
    phone: string;
    location: string;
    specialization?: string;
    yearsExp?: number;
    serviceType?: string;
    bio?: string;
    dateOfBirth?: string;
    avatarFile?: File | null;
    bannerFile?: File | null;
  }) => Promise<{ success: boolean; error?: string; role?: UserRole }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<any | null>(null);
  const [profile, setProfile] = useState<any | null>(null);
  const [role, setRole] = useState<UserRole>(UserRole.CUSTOMER);
  const [loading, setLoading] = useState(true);
  const [bannedNotice, setBannedNotice] = useState<{ reason: string } | null>(() => {
    try {
      const raw = sessionStorage.getItem('eb_banned_notice');
      return raw ? (JSON.parse(raw) as { reason: string }) : null;
    } catch {
      return null;
    }
  });

  const recordBannedNotice = (reason?: string | null) => {
    const notice = {
      reason:
        (reason || '').trim() ||
        'Your account has been suspended by our safety and compliance team. Please contact Customer Service to appeal or get more information.',
    };
    setBannedNotice(notice);
    try {
      sessionStorage.setItem('eb_banned_notice', JSON.stringify(notice));
    } catch {
      // Ignore storage failures
    }
  };

  const clearBannedNotice = () => {
    setBannedNotice(null);
    try {
      sessionStorage.removeItem('eb_banned_notice');
    } catch {
      // Ignore storage failures
    }
  };

  const currentUser: User | null = user ? {
    id: user.id,
    name: profile?.full_name || user.user_metadata?.full_name || user.email?.split('@')[0] || 'User',
    email: user.email || '',
    role: role,
    avatar: profile?.avatar_url || '',
    phone: profile?.phone || '',
    address: profile?.location || '',
    bio: profile?.bio || '',
    serviceType: profile?.service_type || '',
    verificationStatus: mapVerificationStatus(profile?.verification_status),
    dateOfBirth: profile?.date_of_birth || undefined,
    emergencyContactName: profile?.emergency_contact_name || undefined,
    emergencyContactPhone: profile?.emergency_contact_phone || undefined,
    emergencyContactRelationship: profile?.emergency_contact_relationship || undefined
  } : null;

  const fetchProfile = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (data) {
        if (data.is_banned === true) {
          recordBannedNotice(data.banned_reason);
          await supabase.auth.signOut().catch(() => { });
          setUser(null);
          setProfile(null);
          setRole(UserRole.CUSTOMER);
          return { profile: null, role: UserRole.CUSTOMER, banned: true as const };
        }

        const pendingConsent = localStorage.getItem('eb_pending_terms_consent');
        if (pendingConsent && !data.terms_accepted_at) {
          const acceptedIso = new Date().toISOString();
          await supabase
            .from('profiles')
            .update({
              terms_accepted_at: acceptedIso,
              terms_version: CURRENT_TERMS_VERSION
            })
            .eq('id', userId);
          data.terms_accepted_at = acceptedIso;
          data.terms_version = CURRENT_TERMS_VERSION;
          localStorage.removeItem('eb_pending_terms_consent');
        } else if (pendingConsent) {
          localStorage.removeItem('eb_pending_terms_consent');
        }
        setProfile(data);
        const userType = data.user_type?.toLowerCase();
        const targetRole = userType === 'admin' ? UserRole.ADMIN : (userType === 'agent' ? UserRole.AGENT : UserRole.CUSTOMER);
        setRole(targetRole);
        return { profile: data, role: targetRole };
      }
      return { profile: null, role: UserRole.CUSTOMER };
    } catch (err) {
      console.error('Error fetching profile from Supabase:', err);
      return { profile: null, role: UserRole.CUSTOMER };
    }
  };

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (session?.user) {
        const res = await fetchProfile(session.user.id);
        setUser(res.banned ? null : session.user);
      } else {
        setUser(null);
        setProfile(null);
        setRole(UserRole.CUSTOMER);
      }
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session?.user) {
        const res = await fetchProfile(session.user.id);
        setUser(res.banned ? null : session.user);
      } else {
        setUser(null);
        setProfile(null);
        setRole(UserRole.CUSTOMER);
      }
      setLoading(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password
      });

      if (error) {
        if (/banned|suspended/i.test(error.message || '')) {
          recordBannedNotice(
            'Your account has been banned by our safety and compliance team. Reach out to Customer Service if you believe this is an error.'
          );
          return {
            success: false,
            error: 'Your account has been banned. Please contact Everything Beauty Customer Service.',
          };
        }
        return { success: false, error: humanizeError(error) };
      }

      if (data.user) {
        const profileRes = await fetchProfile(data.user.id);
        if (profileRes.banned) {
          return {
            success: false,
            error: 'Your account has been banned. Please contact Everything Beauty Customer Service.',
          };
        }
        clearBannedNotice();
        setUser(data.user);
        return { success: true, role: profileRes.role };
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: humanizeError(err, 'Sign in request failed. Please check your network and try again.') };
    }
  };

  const signInWithGoogle = async (roleIntent?: 'customer' | 'agent' | null) => {
    try {
      if (roleIntent === 'agent' || roleIntent === 'customer') {
        sessionStorage.setItem('eb_auth_intent_role', roleIntent);
      } else {
        sessionStorage.removeItem('eb_auth_intent_role');
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: getPublicAppOrigin()
        }
      });
      if (error) {
        return { success: false, error: humanizeError(error) };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: humanizeError(err, 'Google sign-in request failed. Please try again.') };
    }
  };

  const signInWithGoogleIdToken = async (
    credential: string,
    roleIntent?: 'customer' | 'agent' | null
  ) => {
    try {
      if (roleIntent === 'agent' || roleIntent === 'customer') {
        sessionStorage.setItem('eb_auth_intent_role', roleIntent);
      } else {
        sessionStorage.removeItem('eb_auth_intent_role');
      }
      const { data, error } = await supabase.auth.signInWithIdToken({
        provider: 'google',
        token: credential,
      });
      if (error) {
        if (/banned|suspended/i.test(error.message || '')) {
          recordBannedNotice(
            'Your account has been banned by our safety and compliance team. Reach out to Customer Service if you believe this is an error.'
          );
          return {
            success: false,
            error: 'Your account has been banned. Please contact Everything Beauty Customer Service.',
          };
        }
        return { success: false, error: humanizeError(error) };
      }
      if (data.user) {
        const profileRes = await fetchProfile(data.user.id);
        if (profileRes.banned) {
          return {
            success: false,
            error: 'Your account has been banned. Please contact Everything Beauty Customer Service.',
          };
        }
        clearBannedNotice();
        setUser(data.user);
        return { success: true, role: profileRes.role };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: humanizeError(err, 'Google sign-in failed. Please try again.') };
    }
  };

  const uploadOnboardingMedia = async (
    userId: string,
    avatarFile?: File | null,
    bannerFile?: File | null
  ): Promise<{ avatarUrl?: string; bannerUrl?: string }> => {
    const out: { avatarUrl?: string; bannerUrl?: string } = {};
    const tasks: Promise<void>[] = [];

    if (avatarFile) {
      tasks.push(
        (async () => {
          try {
            const compressed = await compressImageForUpload(avatarFile, 480, 0.84, 'avatar');
            const res = await uploadMedia(userId, compressed, 'avatars');
            if (res.url) out.avatarUrl = res.url;
          } catch (err) {
            console.warn('Onboarding avatar upload skipped:', err);
          }
        })()
      );
    }

    if (bannerFile) {
      tasks.push(
        (async () => {
          try {
            const compressed = await compressImageForUpload(bannerFile, 1400, 0.82);
            const res = await uploadMedia(userId, compressed, 'banners');
            if (res.url) out.bannerUrl = res.url;
          } catch (err) {
            console.warn('Onboarding banner upload skipped:', err);
          }
        })()
      );
    }

    if (tasks.length > 0) {
      await Promise.all(tasks);
    }
    return out;
  };

  const completeProfile = async (profileData: {
    fullName: string;
    userType: 'customer' | 'agent';
    phone: string;
    location: string;
    specialization?: string;
    yearsExp?: number;
    serviceType?: string;
    bio?: string;
    dateOfBirth?: string;
    avatarFile?: File | null;
    bannerFile?: File | null;
  }) => {
    if (!user?.id) {
      return { success: false, error: 'No active session found. Please sign in again.' };
    }

    try {
      let dbServiceType: 'mobile' | 'studio' | 'hybrid' | null = null;
      if (profileData.userType === 'agent') {
        const raw = (profileData.serviceType || '').toLowerCase();
        if (raw === 'in_shop' || raw === 'studio' || raw === 'salon') {
          dbServiceType = 'studio';
        } else if (raw === 'hybrid') {
          dbServiceType = 'hybrid';
        } else {
          dbServiceType = 'mobile';
        }
      } else {
        dbServiceType = null;
      }

      const uploaded = await uploadOnboardingMedia(
        user.id,
        profileData.avatarFile,
        profileData.bannerFile
      );

      const updates: any = {
        id: user.id,
        user_type: profileData.userType,
        full_name: profileData.fullName.trim(),
        phone: profileData.phone.trim(),
        location: profileData.location,
        specialization: profileData.specialization?.trim() || '',
        years_exp: profileData.yearsExp || 0,
        service_type: dbServiceType,
        bio: profileData.bio?.trim() || '',
        verification_status: profileData.userType === 'agent' ? 'pending' : 'verified',
        email: user.email || '',
        avatar_url: uploaded.avatarUrl || profile?.avatar_url || user.user_metadata?.avatar_url || '',
        ...(uploaded.bannerUrl ? { banner_url: uploaded.bannerUrl } : {}),
        terms_accepted_at: profile?.terms_accepted_at || new Date().toISOString(),
        terms_version: CURRENT_TERMS_VERSION,
        updated_at: new Date().toISOString(),
        ...(profileData.dateOfBirth ? { date_of_birth: profileData.dateOfBirth } : {})
      };

      const { error } = await supabase
        .from('profiles')
        .upsert(updates);

      if (error) {
        return { success: false, error: humanizeError(error) };
      }

      const targetRole = profileData.userType === 'agent' ? UserRole.AGENT : UserRole.CUSTOMER;
      setRole(targetRole);
      setProfile((prev: any) => ({ ...prev, ...updates }));
      await fetchProfile(user.id);
      return { success: true, role: targetRole };
    } catch (err: any) {
      return { success: false, error: humanizeError(err, 'Failed to complete profile. Please try again.') };
    }
  };

  const signUp = async (
    email: string,
    password: string,
    profileData: {
      fullName: string;
      userType: 'customer' | 'agent';
      phone?: string;
      location?: string;
      specialization?: string;
      yearsExp?: number;
      serviceType?: string;
      bio?: string;
      dateOfBirth?: string;
      avatarFile?: File | null;
      bannerFile?: File | null;
    }
  ) => {
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: profileData.fullName,
            user_type: profileData.userType
          }
        }
      });

      if (error) {
        return { success: false, error: humanizeError(error) };
      }

      // Supabase returns an empty identities array when the email is already registered (email confirmation enabled)
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return {
          success: false,
          error: 'An account with this email already exists. Please sign in instead.',
        };
      }

      if (data.user) {
        let dbServiceType: 'mobile' | 'studio' | 'hybrid' | null = null;
        if (profileData.userType === 'agent') {
          const raw = (profileData.serviceType || '').toLowerCase();
          if (raw === 'in_shop' || raw === 'studio' || raw === 'salon') {
            dbServiceType = 'studio';
          } else if (raw === 'hybrid') {
            dbServiceType = 'hybrid';
          } else {
            dbServiceType = 'mobile';
          }
        } else {
          dbServiceType = null;
        }

        const uploaded = await uploadOnboardingMedia(
          data.user.id,
          profileData.avatarFile,
          profileData.bannerFile
        );

        const { error: profileErr } = await supabase
          .from('profiles')
          .upsert({
            id: data.user.id,
            user_type: profileData.userType,
            full_name: profileData.fullName,
            phone: profileData.phone || '',
            location: profileData.location || '',
            specialization: profileData.specialization || '',
            years_exp: profileData.yearsExp || 0,
            service_type: dbServiceType,
            bio: profileData.bio || '',
            verification_status: profileData.userType === 'agent' ? 'pending' : 'verified',
            email: email,
            ...(uploaded.avatarUrl ? { avatar_url: uploaded.avatarUrl } : {}),
            ...(uploaded.bannerUrl ? { banner_url: uploaded.bannerUrl } : {}),
            terms_accepted_at: new Date().toISOString(),
            terms_version: CURRENT_TERMS_VERSION,
            updated_at: new Date().toISOString(),
            ...(profileData.dateOfBirth ? { date_of_birth: profileData.dateOfBirth } : {})
          });

        if (profileErr) {
          console.error('[Everything Beauty System Error]:', profileErr);
          if (/18 or older|age|date_of_birth/i.test(profileErr.message || '')) {
            return { success: false, error: 'You must be at least 18 years old to join Everything Beauty.' };
          }
        }

        await fetchProfile(data.user.id);
        setUser(data.user);
        const assignedRole = profileData.userType === 'agent' ? UserRole.AGENT : UserRole.CUSTOMER;
        return { success: true, role: assignedRole };
      }

      return { success: true, role: profileData.userType === 'agent' ? UserRole.AGENT : UserRole.CUSTOMER };
    } catch (err: any) {
      return { success: false, error: humanizeError(err, 'Registration failed. Please check your internet and try again.') };
    }
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
    setRole(UserRole.CUSTOMER);
  };

  const refreshProfile = async () => {
    if (user?.id) {
      await fetchProfile(user.id);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        currentUser,
        role,
        profile,
        loading,
        bannedNotice,
        clearBannedNotice,
        signIn,
        signInWithGoogle,
        signInWithGoogleIdToken,
        signUp,
        completeProfile,
        signOut,
        refreshProfile
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
