import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { supabase as directSupabaseClient } from '../supabaseClient.js';
import { Personnel, UserAccount, DateWiseParadeRecord, ALL_BATTERIES, normalizeBattery, ServiceActivityRecord, ServiceActivityType, FamilyManRecord, LeaveManagementRecord } from '../types/index.ts';
import { CourseDefinition, CourseQualificationRecord } from '../data/courseQualificationData.ts';
import { TrgModuleType, TrgModuleDef, TrgRecord, IpftBoardDef, inferIpftBiannual, parseTrgMetaFromRemarks, serializeTrgMetaToRemarks } from '../data/trgStateData.ts';
import { RetYearStateSnapshot } from '../data/retStateSeedData.ts';
import { IpftBiannualStateSnapshot } from '../data/ipftStateSeedData.ts';
import { SpdMarchYearStateSnapshot } from '../data/spdMarchStateSeedData.ts';

// Read Vite client-side environment variables or fallback to direct client credentials
const DEFAULT_SUPABASE_URL = "https://pulzsiyjvnshychyxuix.supabase.co";
const DEFAULT_SUPABASE_KEY = "sb_publishable_m28aWJJe6dXa5kZHV1NU8w_BMDt2uz5";

const SUPABASE_URL = (
  (typeof import.meta !== 'undefined' && import.meta?.env?.VITE_SUPABASE_URL) ||
  (typeof process !== 'undefined' && process?.env?.VITE_SUPABASE_URL) ||
  (typeof process !== 'undefined' && process?.env?.SUPABASE_URL) ||
  DEFAULT_SUPABASE_URL
).trim();

const SUPABASE_ANON_KEY = (
  (typeof import.meta !== 'undefined' && import.meta?.env?.VITE_SUPABASE_ANON_KEY) ||
  (typeof process !== 'undefined' && process?.env?.VITE_SUPABASE_ANON_KEY) ||
  (typeof process !== 'undefined' && process?.env?.SUPABASE_PUBLISHABLE_KEY) ||
  DEFAULT_SUPABASE_KEY
).trim();

let clientInstance: SupabaseClient | null = (directSupabaseClient as unknown as SupabaseClient) || null;

export const isSupabaseConfigured = (): boolean => {
  return true;
};

export const getSupabaseClient = (): SupabaseClient => {
  if (!clientInstance) {
    try {
      clientInstance = (directSupabaseClient as unknown as SupabaseClient) || createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
        },
      });
    } catch (err) {
      console.warn('Failed to initialize Supabase client:', err);
      return directSupabaseClient as unknown as SupabaseClient;
    }
  }
  return clientInstance;
};

export const testSupabaseConnection = async (): Promise<{
  success: boolean;
  message: string;
  url?: string;
}> => {
  if (!isSupabaseConfigured()) {
    return {
      success: false,
      message: 'Supabase URL অথবা Anon Key সেট করা হয়নি। অনুগ্রহ করে .env ফাইলে VITE_SUPABASE_URL ও VITE_SUPABASE_ANON_KEY যুক্ত করুন।',
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return {
      success: false,
      message: 'Supabase ক্লায়েন্ট ইনিশিয়ালাইজ করা সম্ভব হয়নি।',
    };
  }

  try {
    // Attempt a light query on authorized_users or metadata
    const { error } = await client.from('authorized_users').select('count', { count: 'exact', head: true });
    if (error && error.code !== 'PGRST116') {
      // Table might not exist yet, but connection is reached if it gave table error
      if (error.message.includes('relation "public.authorized_users" does not exist') || error.code === '42P01') {
        return {
          success: true,
          url: SUPABASE_URL,
          message: 'Supabase কানেকশন সফল! তবে প্রয়োজনীয় টেবিলগুলো এখনো তৈরি হয়নি। নিচের SQL স্ক্রিপ্টটি Supabase SQL Editor-এ রান করুন।',
        };
      }
      return {
        success: false,
        message: `Supabase ত্রুটি: ${error.message} (${error.code || ''})`,
      };
    }
    return {
      success: true,
      url: SUPABASE_URL,
      message: 'Supabase PostgreSQL ডাটাবেজ সফলভাবে সংযুক্ত রয়েছে!',
    };
  } catch (err: any) {
    return {
      success: false,
      message: `কানেকশন টেস্ট ব্যর্থ হয়েছে: ${err?.message || 'Unknown network error'}`,
    };
  }
};

/**
 * Synchronize Authorized Users (Gmail Whitelist & Admin User Accounts) to Supabase
 * Handles full reconciliation: deletes users from Supabase that are not in the local active users list,
 * and upserts all remaining active users.
 */
export const syncAuthorizedUsersToSupabase = async (
  users: UserAccount[]
): Promise<{ success: boolean; count: number; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, count: 0, error: 'Supabase configured নয়।' };
  }

  try {
    // 1. Fetch current users in Supabase to calculate difference (prune deleted users) and preserve existing passwords
    const { data: existingRows, error: fetchErr } = await client
      .from('authorized_users')
      .select('id, email, name, approved_by');

    if (fetchErr) {
      console.warn('Supabase fetch existing users notice:', fetchErr.message);
    }

    const existingMetaMap = new Map<string, { by?: string; pwd?: string; u?: string }>();
    if (existingRows) {
      for (const row of existingRows) {
        if (row.approved_by && typeof row.approved_by === 'string' && row.approved_by.trim().startsWith('{')) {
          try {
            const parsed = JSON.parse(row.approved_by);
            if (row.id) existingMetaMap.set(row.id, parsed);
            if (row.email) existingMetaMap.set(row.email.toLowerCase(), parsed);
            if (parsed.u) existingMetaMap.set(parsed.u.toLowerCase(), parsed);
          } catch (e) {}
        }
      }
    }

    // Build sets of active user identifiers
    const activeEmails = new Set<string>();
    const activeIds = new Set<string>();
    const activeUsernames = new Set<string>();

    const payload = users.map((u) => {
      const userEmail = (u.email && u.email.trim().length > 0)
        ? u.email.toLowerCase().trim()
        : `${(u.username || u.id).toLowerCase().replace(/[^a-z0-9_-]/g, '_')}@10med.internal`;

      activeEmails.add(userEmail);
      if (u.email) activeEmails.add(u.email.toLowerCase().trim());
      if (u.id) activeIds.add(u.id);
      if (u.username) activeUsernames.add(u.username.toLowerCase().trim());

      const existingMeta =
        existingMetaMap.get(u.id) ||
        (u.email ? existingMetaMap.get(u.email.toLowerCase().trim()) : undefined) ||
        (u.username ? existingMetaMap.get(u.username.toLowerCase().trim()) : undefined);

      const finalPwd = u.password || existingMeta?.pwd || '';
      const finalU =
        u.username ||
        existingMeta?.u ||
        (userEmail.endsWith('@10med.internal')
          ? userEmail.replace('@10med.internal', '')
          : userEmail.split('@')[0]);
      const finalBy = u.approvedBy || existingMeta?.by || 'Admin';

      const userMeta = JSON.stringify({
        by: finalBy,
        pwd: finalPwd,
        u: finalU,
      });

      return {
        id: u.id || `user_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        email: userEmail,
        name: u.name || u.username,
        rank: u.rank || 'Capt',
        role: u.role || 'Offr',
        assigned_battery: u.assignedBattery || (u.assignedBatteries && u.assignedBatteries[0]) || 'HQ Bty',
        is_approved: u.isApproved !== false,
        approved_by: userMeta,
        approved_at: u.approvedAt || new Date().toISOString(),
      };
    });

    // 2. Prune rows from Supabase that were deleted locally
    if (existingRows && existingRows.length > 0) {
      const idsToDelete: string[] = [];
      const emailsToDelete: string[] = [];

      for (const row of existingRows) {
        const rowEmail = (row.email || '').toLowerCase().trim();
        const rowId = row.id;
        const rowUsername = rowEmail.endsWith('@10med.internal')
          ? rowEmail.replace('@10med.internal', '')
          : (rowEmail.split('@')[0] || '');

        const isMatch =
          (rowEmail && activeEmails.has(rowEmail)) ||
          (rowId && activeIds.has(rowId)) ||
          (rowUsername && activeUsernames.has(rowUsername));

        if (!isMatch) {
          if (rowId) idsToDelete.push(rowId);
          if (rowEmail) emailsToDelete.push(rowEmail);
        }
      }

      if (idsToDelete.length > 0) {
        await client.from('authorized_users').delete().in('id', idsToDelete);
      }
      if (emailsToDelete.length > 0) {
        await client.from('authorized_users').delete().in('email', emailsToDelete);
      }
    }

    if (payload.length === 0) {
      return { success: true, count: 0 };
    }

    // 3. Upsert current active users
    const { error } = await client
      .from('authorized_users')
      .upsert(payload, { onConflict: 'email' });

    if (error) {
      throw error;
    }

    return { success: true, count: payload.length };
  } catch (err: any) {
    return { success: false, count: 0, error: err?.message || 'Supabase sync failed' };
  }
};

/**
 * Upsert a single Authorized User to Supabase without pruning other users
 */
export const upsertAuthorizedUserToSupabase = async (
  u: UserAccount
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Supabase configured নয়।' };
  }

  try {
    const userEmail =
      u.email && u.email.trim().length > 0
        ? u.email.toLowerCase().trim()
        : `${(u.username || u.id).toLowerCase().replace(/[^a-z0-9_-]/g, '_')}@10med.internal`;

    const finalU =
      u.username ||
      (userEmail.endsWith('@10med.internal')
        ? userEmail.replace('@10med.internal', '')
        : userEmail.split('@')[0]);

    const userMeta = JSON.stringify({
      by: u.approvedBy || 'Admin',
      pwd: u.password || '',
      u: finalU,
    });

    const row = {
      id: u.id || `user_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      email: userEmail,
      name: u.name || u.username,
      rank: u.rank || 'Capt',
      role: u.role || 'Offr',
      assigned_battery: u.assignedBattery || (u.assignedBatteries && u.assignedBatteries[0]) || 'HQ Bty',
      is_approved: u.isApproved !== false,
      approved_by: userMeta,
      approved_at: u.approvedAt || new Date().toISOString(),
    };

    const { error } = await client
      .from('authorized_users')
      .upsert([row], { onConflict: 'email' });

    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Supabase user upsert failed' };
  }
};

/**
 * Delete Authorized User from Supabase by ID, email, username, or synthetic internal email
 */
export const deleteAuthorizedUserFromSupabase = async (
  userId: string,
  userEmail?: string,
  username?: string
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Supabase configured নয়।' };
  }

  try {
    // Delete by ID
    if (userId) {
      await client.from('authorized_users').delete().eq('id', userId);
    }

    // Delete by explicit email if available
    if (userEmail && userEmail.trim()) {
      const cleanEmail = userEmail.toLowerCase().trim();
      await client.from('authorized_users').delete().eq('email', cleanEmail);
    }

    // Delete by synthetic email and username variants
    if (username && username.trim()) {
      const cleanU = username.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '_');
      const syntheticEmail = `${cleanU}@10med.internal`;
      await client.from('authorized_users').delete().eq('email', syntheticEmail);
      await client.from('authorized_users').delete().eq('id', cleanU);
      await client.from('authorized_users').delete().eq('id', `user_${cleanU}`);
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
};

/**
 * Synchronize Master Personnel to Supabase
 */
export const syncPersonnelToSupabase = async (
  personnel: Personnel[]
): Promise<{ success: boolean; count: number; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, count: 0, error: 'Supabase configured নয়।' };
  }

  try {
    const seenArmyNos = new Set<string>();
    const allRows = personnel.map((p) => {
      let armyNo = (p.snkNo || p.id).trim();
      if (seenArmyNos.has(armyNo)) {
        armyNo = `${armyNo}-${p.id}`;
      }
      seenArmyNos.add(armyNo);

      const extraFields: Record<string, any> = {
        outOfUnitCategory: p.outOfUnitCategory,
        outOfUnitLocation: p.outOfUnitLocation,
        outOfUnitStartDate: p.outOfUnitStartDate,
        outOfUnitEndDate: p.outOfUnitEndDate,
        outOfUnitAuthority: p.outOfUnitAuthority,
        outOfUnitRemarks: p.outOfUnitRemarks,
        runningCourseRemarks: p.runningCourseRemarks,
        leaveRemarks: p.leaveRemarks,
        trgRemarks: p.trgRemarks && Object.values(p.trgRemarks).some((v) => v !== undefined && v !== null && v !== '') ? p.trgRemarks : undefined,
        location: p.location,
        authority: p.authority,
        remarks: p.remarks || p.rmk,
        startDate: p.startDate,
        endDate: p.endDate,
        durationDays: p.durationDays,
        remainingDays: p.remainingDays,
        leaveType: p.leaveType,
        leaveFrom: p.leaveFrom,
        leaveTo: p.leaveTo,
        leaveAddress: p.leaveAddress,
        courseName: p.courseName,
        courseLocation: p.courseLocation,
        courseFrom: p.courseFrom,
        courseTo: p.courseTo,
        courseDuration: p.courseDuration,
        sickType: p.sickType,
        hospitalName: p.hospitalName,
        details: p.statusDetails,
        activityHistory: Array.isArray(p.activityHistory) && p.activityHistory.length > 0 ? p.activityHistory : undefined,
        enlistmentDate: p.enlistmentDate,
        batch: p.batch,
        previousUnit: p.previousUnit,
        permanentAddress: p.permanentAddress,
        emergencyContact: p.emergencyContact,
        diagnosis: p.diagnosis,
        admissionDate: p.admissionDate,
        reviewDate: p.reviewDate,
        comdAssignment: p.comdAssignment,
        comdFrom: p.comdFrom,
        comdTo: p.comdTo,
        comdAuthority: p.comdAuthority,
      };

      const hasExtra = Object.entries(extraFields).some(
        ([k, v]) => k !== 'details' && v !== undefined && v !== null && v !== ''
      );
      const statusDetailsStr = hasExtra
        ? JSON.stringify(extraFields)
        : (p.statusDetails || '');

      return {
        id: p.id,
        army_no: armyNo,
        rank: p.rk,
        name: p.name,
        battery: p.battery,
        trade: p.trade || 'Gnr',
        parade_status: p.status || 'In Unit',
        status_details: statusDetailsStr,
        medical_category: p.medicalCategory || 'AYE',
        contact_no: p.phone || p.mobileNo || '',
        blood_group: p.bloodGroup || '',
      };
    });

    // Process in batches of 100 for safety
    const batchSize = 100;
    let successCount = 0;

    for (let i = 0; i < allRows.length; i += batchSize) {
      const chunk = allRows.slice(i, i + batchSize);

      const { error } = await client
        .from('personnel')
        .upsert(chunk, { onConflict: 'id' });

      if (error) throw error;
      successCount += chunk.length;
    }

    return { success: true, count: successCount };
  } catch (err: any) {
    return { success: false, count: 0, error: err?.message || 'Personnel sync failed' };
  }
};

/**
 * Upsert a single personnel record directly to Supabase
 */
export const upsertSinglePersonnelToSupabase = async (
  p: Personnel
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase configured নয়।' };
  try {
    const extraFields: Record<string, any> = {
      outOfUnitCategory: p.outOfUnitCategory,
      outOfUnitLocation: p.outOfUnitLocation,
      outOfUnitStartDate: p.outOfUnitStartDate,
      outOfUnitEndDate: p.outOfUnitEndDate,
      outOfUnitAuthority: p.outOfUnitAuthority,
      outOfUnitRemarks: p.outOfUnitRemarks,
      runningCourseRemarks: p.runningCourseRemarks,
      leaveRemarks: p.leaveRemarks,
      trgRemarks: p.trgRemarks && Object.values(p.trgRemarks).some((v) => v !== undefined && v !== null && v !== '') ? p.trgRemarks : undefined,
      location: p.location,
      authority: p.authority,
      remarks: p.remarks || p.rmk,
      startDate: p.startDate,
      endDate: p.endDate,
      durationDays: p.durationDays,
      remainingDays: p.remainingDays,
      leaveType: p.leaveType,
      leaveFrom: p.leaveFrom,
      leaveTo: p.leaveTo,
      leaveAddress: p.leaveAddress,
      courseName: p.courseName,
      courseLocation: p.courseLocation,
      courseFrom: p.courseFrom,
      courseTo: p.courseTo,
      courseDuration: p.courseDuration,
      sickType: p.sickType,
      hospitalName: p.hospitalName,
      details: p.statusDetails,
      activityHistory: Array.isArray(p.activityHistory) && p.activityHistory.length > 0 ? p.activityHistory : undefined,
      enlistmentDate: p.enlistmentDate,
      batch: p.batch,
      previousUnit: p.previousUnit,
      permanentAddress: p.permanentAddress,
      emergencyContact: p.emergencyContact,
      diagnosis: p.diagnosis,
      admissionDate: p.admissionDate,
      reviewDate: p.reviewDate,
      comdAssignment: p.comdAssignment,
      comdFrom: p.comdFrom,
      comdTo: p.comdTo,
      comdAuthority: p.comdAuthority,
    };

    const hasExtra = Object.entries(extraFields).some(
      ([k, v]) => k !== 'details' && v !== undefined && v !== null && v !== ''
    );
    const statusDetailsStr = hasExtra
      ? JSON.stringify(extraFields)
      : (p.statusDetails || '');

    const row = {
      id: p.id,
      army_no: (p.snkNo || p.id).trim(),
      rank: p.rk,
      name: p.name,
      battery: p.battery,
      trade: p.trade || 'Gnr',
      parade_status: p.status || 'In Unit',
      status_details: statusDetailsStr,
      medical_category: p.medicalCategory || 'AYE',
      contact_no: p.phone || p.mobileNo || '',
      blood_group: p.bloodGroup || '',
    };
    const { error } = await client.from('personnel').upsert([row], { onConflict: 'id' });
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    console.warn('Supabase upsertSinglePersonnel error:', err?.message);
    return { success: false, error: err?.message };
  }
};

/**
 * Propagate personnel identity changes (battery, rank, name, snkNo, trade)
 * across secondary Supabase tables & state blobs (`course_cadre`, `trg_state`,
 * `family_man_state`, `leave_management`, and `duty_*` parade_records).
 */
export const syncPersonnelProfileAcrossTablesInSupabase = async (
  p: Personnel,
  previousSnkNo?: string
): Promise<void> => {
  const client = getSupabaseClient();
  if (!client) return;

  const cleanSnk = (p.snkNo || '').trim();
  const cleanPrevSnk = (previousSnkNo || '').trim();
  const snkCandidates = Array.from(
    new Set([cleanSnk, cleanPrevSnk].filter(Boolean))
  );

  try {
    // 1. Update `course_cadre` rows for this soldier
    for (const snk of snkCandidates) {
      await client
        .from('course_cadre')
        .update({
          snk_no: cleanSnk || snk,
          name: p.name,
          rk: p.rk,
          battery: p.battery,
        })
        .ilike('snk_no', snk);
    }

    // 2. Update `trg_state` rows for this soldier
    for (const snk of snkCandidates) {
      await client
        .from('trg_state')
        .update({
          snk_no: cleanSnk || snk,
          name: p.name,
          rk: p.rk,
          battery: p.battery,
        })
        .ilike('snk_no', snk);
    }

    // 3. Update `family_man_state` & `leave_management` stored inside `parade_records`
    const matchesSoldier = (rec: { personnelId?: string; snkNo?: string }) => {
      if (rec.personnelId && rec.personnelId === p.id) return true;
      const rSnk = (rec.snkNo || '').trim().toLowerCase();
      return Boolean(
        rSnk &&
          snkCandidates.some((c) => c.toLowerCase() === rSnk)
      );
    };

    const [fmRes, lmRes] = await Promise.all([
      fetchFamilyManStateFromSupabase().catch(() => ({ success: false, records: [] as FamilyManRecord[] })),
      fetchLeaveManagementFromSupabase().catch(() => ({ success: false, records: [] as LeaveManagementRecord[] })),
    ]);

    if (fmRes.success && fmRes.records.length > 0) {
      let changed = false;
      const nextFm = fmRes.records.map((rec) => {
        if (!matchesSoldier(rec)) return rec;
        if (
          rec.rk === p.rk &&
          rec.name === p.name &&
          rec.battery === p.battery &&
          rec.snkNo === p.snkNo &&
          rec.trade === (p.trade || rec.trade)
        ) {
          return rec;
        }
        changed = true;
        return {
          ...rec,
          personnelId: p.id,
          snkNo: p.snkNo,
          rk: p.rk,
          name: p.name,
          battery: p.battery,
          trade: p.trade || rec.trade || '-',
        };
      });
      if (changed) {
        await saveFamilyManStateToSupabase(nextFm);
      }
    }

    if (lmRes.success && lmRes.records.length > 0) {
      let changed = false;
      const nextLm = lmRes.records.map((rec) => {
        if (!matchesSoldier(rec)) return rec;
        if (
          rec.rk === p.rk &&
          rec.name === p.name &&
          rec.battery === p.battery &&
          rec.snkNo === p.snkNo
        ) {
          return rec;
        }
        changed = true;
        return {
          ...rec,
          personnelId: p.id,
          snkNo: p.snkNo,
          rk: p.rk,
          name: p.name,
          battery: p.battery,
        };
      });
      if (changed) {
        await saveLeaveManagementToSupabase(nextLm);
      }
    }
  } catch (err: any) {
    console.warn('Cross-table personnel sync note:', err?.message);
  }
};

/**
 * Batch update status for multiple personnel in Supabase
 */
export const batchUpdatePersonnelStatusInSupabase = async (
  ids: string[],
  status: string,
  statusDetails?: string
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client || ids.length === 0) return { success: false, error: 'No client or IDs' };
  try {
    const { error } = await client
      .from('personnel')
      .update({
        parade_status: status,
        status_details: statusDetails || '',
      })
      .in('id', ids);
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    console.warn('Supabase batch update status error:', err?.message);
    return { success: false, error: err?.message };
  }
};

/**
 * Delete a single personnel record from Supabase
 */
export const deleteSinglePersonnelFromSupabase = async (
  id: string,
  armyNo?: string
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase configured নয়।' };
  try {
    let query = client.from('personnel').delete();
    if (id) {
      query = query.eq('id', id);
    } else if (armyNo) {
      query = query.eq('army_no', armyNo);
    }
    const { error } = await query;
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    console.warn('Supabase deleteSinglePersonnel error:', err?.message);
    return { success: false, error: err?.message };
  }
};

/**
 * Fetch Whitelisted Users from Supabase
 */
export const fetchAuthorizedUsersFromSupabase = async (): Promise<{
  success: boolean;
  users?: UserAccount[];
  error?: string;
}> => {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Supabase configured নয়।' };
  }

  try {
    const { data, error } = await client
      .from('authorized_users')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;

    const mapped: UserAccount[] = (data || []).map((row: any) => {
      let parsedApprovedBy = row.approved_by || 'System Bootstrap';
      let parsedPassword = '';
      let parsedUsername = '';

      if (row.approved_by && typeof row.approved_by === 'string' && row.approved_by.startsWith('{')) {
        try {
          const meta = JSON.parse(row.approved_by);
          if (meta.by) parsedApprovedBy = meta.by;
          if (meta.pwd) parsedPassword = meta.pwd;
          if (meta.u) parsedUsername = meta.u;
        } catch (e) {}
      }

      const isInternalEmail = row.email && row.email.endsWith('@10med.internal');
      if (!parsedUsername) {
        parsedUsername = isInternalEmail 
          ? row.email.replace('@10med.internal', '') 
          : row.email ? row.email.split('@')[0] : `user_${row.id}`;
      }

      return {
        id: row.id,
        username: parsedUsername,
        password: parsedPassword,
        name: row.name,
        rank: row.rank,
        role: row.role,
        assignedBattery: (row.assigned_battery ? normalizeBattery(row.assigned_battery) : row.assigned_battery) as any,
        assignedBatteries:
          row.role === 'Admin' || row.role === 'CO' || row.role === 'Offr' || row.role === 'RSM'
            ? ALL_BATTERIES
            : [normalizeBattery(row.assigned_battery) as any],
        email: row.email,
        isApproved: row.is_approved !== false,
        approvedBy: parsedApprovedBy,
        approvedAt: row.approved_at,
      };
    });

    return { success: true, users: mapped };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
};

/**
 * Verify User Credentials Directly with Supabase Database
 * Login strictly succeeds ONLY if username and password match Supabase!
 */
export const verifyUserCredentialsInSupabase = async (
  usernameOrEmail: string,
  passwordInput: string
): Promise<{ success: boolean; user?: UserAccount; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Supabase ডাটাবেজ কানেকশন পাওয়া যায়নি।' };
  }

  try {
    const cleanInput = usernameOrEmail.trim().toLowerCase();
    const cleanPass = passwordInput.trim();

    if (!cleanInput) {
      return { success: false, error: 'অনুগ্রহ করে ইউজারনেম বা ইমেইল প্রদান করুন।' };
    }
    if (!cleanPass) {
      return { success: false, error: 'অনুগ্রহ করে পাসওয়ার্ড প্রদান করুন।' };
    }

    const { data, error } = await client
      .from('authorized_users')
      .select('*');

    if (error) {
      throw error;
    }

    if (!data || data.length === 0) {
      return { success: false, error: 'Supabase ডাটাবেজে কোনো অনুমোদিত ইউজার পাওয়া যায়নি।' };
    }

    let matchedRow: any = null;
    let matchedUsername = '';
    let matchedPassword = '';
    let matchedApprovedBy = 'System';

    for (const row of data) {
      let rowUsername = '';
      let rowPassword = '';
      let rowApprovedBy = row.approved_by || 'System';

      if (row.approved_by && typeof row.approved_by === 'string' && row.approved_by.startsWith('{')) {
        try {
          const meta = JSON.parse(row.approved_by);
          if (meta.u) rowUsername = meta.u;
          if (meta.pwd) rowPassword = meta.pwd;
          if (meta.by) rowApprovedBy = meta.by;
        } catch (e) {}
      }

      const emailLower = (row.email || '').toLowerCase().trim();
      const idLower = (row.id || '').toLowerCase().trim();

      if (!rowUsername) {
        if (emailLower.endsWith('@10med.internal')) {
          rowUsername = emailLower.replace('@10med.internal', '');
        } else if (emailLower) {
          rowUsername = emailLower.split('@')[0];
        } else {
          rowUsername = idLower;
        }
      }

      const uLower = rowUsername.toLowerCase().trim();
      const isMatch =
        uLower === cleanInput ||
        emailLower === cleanInput ||
        idLower === cleanInput ||
        (cleanInput === 'guest' && (uLower === 'guest' || idLower.includes('guest')));

      if (isMatch) {
        matchedRow = row;
        matchedUsername = rowUsername;
        matchedPassword = rowPassword;
        matchedApprovedBy = rowApprovedBy;
        break;
      }
    }

    if (!matchedRow) {
      return {
        success: false,
        error: `ভুল ইউজারনেম! '${usernameOrEmail}' নামে Supabase ডাটাবেজে কোনো অ্যাকাউন্ট পাওয়া যায়নি।`,
      };
    }

    if (matchedRow.is_approved === false) {
      return {
        success: false,
        error: 'আপনার অ্যাকাউন্টটি Supabase ডাটাবেজে নিষ্ক্রিয় বা স্থগিত করা হয়েছে।',
      };
    }

    if (!matchedPassword) {
      return {
        success: false,
        error: 'এই ইউজারের পাসওয়ার্ড Supabase ডাটাবেজে পাওয়া যায়নি। অ্যাডমিনকে পাসওয়ার্ড রিসেট করতে বলুন।',
      };
    }

    if (cleanPass !== matchedPassword) {
      return {
        success: false,
        error: 'ভুল পাসওয়ার্ড! Supabase ডাটাবেজের তথ্যের সাথে মিলছে না।',
      };
    }

    const verifiedUser: UserAccount = {
      id: matchedRow.id,
      username: matchedUsername,
      password: matchedPassword,
      name: matchedRow.name,
      rank: matchedRow.rank,
      role: matchedRow.role,
      assignedBattery: (matchedRow.assigned_battery ? normalizeBattery(matchedRow.assigned_battery) : matchedRow.assigned_battery) as any,
      assignedBatteries:
        matchedRow.role === 'Admin' || matchedRow.role === 'CO' || matchedRow.role === 'Offr' || matchedRow.role === 'RSM'
          ? ALL_BATTERIES
          : [normalizeBattery(matchedRow.assigned_battery) as any],
      email: matchedRow.email,
      isApproved: true,
      approvedBy: matchedApprovedBy,
      approvedAt: matchedRow.approved_at,
    };

    return { success: true, user: verifiedUser };
  } catch (err: any) {
    return {
      success: false,
      error: 'Supabase যাচাইকরণ ব্যর্থ: ' + (err?.message || 'ডাটাবেজ সংযোগে সমস্যা'),
    };
  }
};

/**
 * Fetch Personnel from Supabase
 */
export const fetchPersonnelFromSupabase = async (): Promise<{
  success: boolean;
  personnel?: Personnel[];
  error?: string;
}> => {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Supabase configured নয়।' };
  }

  try {
    const pageSize = 1000;
    let allRows: any[] = [];
    let from = 0;

    while (true) {
      const { data, error } = await client
        .from('personnel')
        .select('*')
        .range(from, from + pageSize - 1);

      if (error) throw error;
      if (!data || data.length === 0) break;
      allRows = allRows.concat(data);
      if (data.length < pageSize) break;
      from += pageSize;
    }

    const mappedList: Personnel[] = allRows.map((row: any) => {
      let extra: Record<string, any> = {};
      if (row.status_details && typeof row.status_details === 'string' && row.status_details.trim().startsWith('{')) {
        try {
          extra = JSON.parse(row.status_details);
        } catch (e) {}
      }

      const rawStatus = (row.parade_status || 'In Unit').trim();
      const rawDetails = extra.details || (typeof row.status_details === 'string' && !row.status_details.trim().startsWith('{') ? row.status_details : '');
      const detailsLower = (rawDetails || '').toLowerCase();
      const statusLower = rawStatus.toLowerCase();

      // Resolve outOfUnitCategory, leaveType, and normalized status
      let derivedOutOfUnitCategory: any = extra.outOfUnitCategory || undefined;
      let derivedLeaveType = extra.leaveType || undefined;
      let resolvedStatus = rawStatus;
      let location = extra.location || extra.outOfUnitLocation || undefined;
      let courseName = extra.courseName || undefined;
      let hospitalName = extra.hospitalName || undefined;

      const isExplicitlyInUnit = statusLower === 'in unit' || statusLower === 'present';

      if (isExplicitlyInUnit && !derivedOutOfUnitCategory) {
        resolvedStatus = 'In Unit';
        location = undefined;
        courseName = undefined;
        hospitalName = undefined;
        derivedLeaveType = undefined;
      } else if (!derivedOutOfUnitCategory) {
        if (rawStatus === 'Civilian' || detailsLower.includes('civilian')) {
          resolvedStatus = 'Civilian';
        } else if (rawStatus === 'P/Lve' || /\bp\/lve\b/i.test(rawDetails)) {
          derivedOutOfUnitCategory = 'P/Lve';
          derivedLeaveType = 'P/Lve';
          resolvedStatus = 'P/Lve';
        } else if (rawStatus === 'C/Lve' || /\bc\/lve\b/i.test(rawDetails)) {
          derivedOutOfUnitCategory = 'C/Lve';
          derivedLeaveType = 'C/Lve';
          resolvedStatus = 'C/Lve';
        } else if (statusLower.includes('leave')) {
          if (/\bp\/lve\b/i.test(rawDetails)) {
            derivedOutOfUnitCategory = 'P/Lve';
            derivedLeaveType = 'P/Lve';
            resolvedStatus = 'P/Lve';
          } else {
            derivedOutOfUnitCategory = 'C/Lve';
            derivedLeaveType = 'C/Lve';
            resolvedStatus = 'C/Lve';
          }
        } else if (rawStatus === 'Course/Trg' || rawStatus === 'Course' || /^course\b/i.test(rawDetails)) {
          derivedOutOfUnitCategory = 'Course';
          resolvedStatus = 'Course';
          if (!courseName && rawDetails.includes(':')) {
            courseName = rawDetails.split(':')[1]?.trim();
          }
        } else if (rawStatus === 'CMH/Sick' || rawStatus === 'CMH' || /^cmh\b/i.test(rawDetails)) {
          derivedOutOfUnitCategory = 'CMH';
          resolvedStatus = 'CMH';
          if (!hospitalName && rawDetails) {
            hospitalName = rawDetails;
          }
        } else if (rawStatus === 'ERE' || /\b(ere|dgfi|bgb)\b/i.test(rawDetails)) {
          derivedOutOfUnitCategory = 'ERE';
          resolvedStatus = 'ERE';
          if (!location && rawDetails) location = rawDetails;
        } else if (rawStatus === 'Msn' || /\b(mission|un\s*mission|msn)\b/i.test(rawDetails)) {
          derivedOutOfUnitCategory = 'Msn';
          resolvedStatus = 'Msn';
          if (!location && rawDetails) location = rawDetails;
        } else if (rawStatus === 'Attached Out' || rawStatus === 'Att' || /\batt(ached|s)?\b/i.test(rawDetails)) {
          derivedOutOfUnitCategory = 'Att';
          resolvedStatus = 'Att';
          if (!location && rawDetails) location = rawDetails;
        } else if (rawStatus === 'FDMN' || /\bfdmn\b/i.test(rawDetails) || detailsLower.includes('হোয়াইকং')) {
          derivedOutOfUnitCategory = 'FDMN';
          resolvedStatus = 'FDMN';
          if (!location && rawDetails) location = rawDetails;
        } else if (rawStatus === 'Temp Duty' || rawStatus === 'Comd' || /\bcomd\b/i.test(rawDetails)) {
          derivedOutOfUnitCategory = 'Comd';
          resolvedStatus = 'Comd';
          if (!location && rawDetails) location = rawDetails;
        }
      }

      const stripOutOfUnit = isExplicitlyInUnit && !derivedOutOfUnitCategory;

      return {
        id: row.id,
        snkNo: row.army_no || row.id,
        rk: row.rank || 'Snk',
        name: row.name || '',
        battery: (normalizeBattery(row.battery || 'HQ Bty') || 'HQ Bty') as any,
        trade: row.trade || 'Gnr',
        status: resolvedStatus,
        statusDetails: stripOutOfUnit ? '' : rawDetails,
        medicalCategory: row.medical_category || 'AYE',
        phone: row.contact_no || '',
        mobileNo: row.contact_no || '',
        bloodGroup: row.blood_group || '',
        outOfUnitCategory: stripOutOfUnit ? undefined : derivedOutOfUnitCategory,
        outOfUnitLocation: stripOutOfUnit ? undefined : (extra.outOfUnitLocation || location),
        outOfUnitStartDate: stripOutOfUnit ? undefined : (extra.outOfUnitStartDate || extra.startDate),
        outOfUnitEndDate: stripOutOfUnit ? undefined : (extra.outOfUnitEndDate || extra.endDate),
        outOfUnitAuthority: stripOutOfUnit ? undefined : (extra.outOfUnitAuthority || extra.authority),
        outOfUnitRemarks: stripOutOfUnit ? undefined : extra.outOfUnitRemarks,
        runningCourseRemarks: stripOutOfUnit ? undefined : extra.runningCourseRemarks,
        leaveRemarks: extra.leaveRemarks,
        trgRemarks: extra.trgRemarks && typeof extra.trgRemarks === 'object' ? extra.trgRemarks : undefined,
        location: stripOutOfUnit ? undefined : location,
        authority: stripOutOfUnit ? undefined : extra.authority,
        remarks: extra.remarks,
        startDate: stripOutOfUnit ? undefined : extra.startDate,
        endDate: stripOutOfUnit ? undefined : extra.endDate,
        durationDays: stripOutOfUnit ? undefined : extra.durationDays,
        remainingDays: stripOutOfUnit ? undefined : extra.remainingDays,
        leaveType: stripOutOfUnit ? undefined : derivedLeaveType,
        leaveFrom: stripOutOfUnit ? undefined : extra.leaveFrom,
        leaveTo: stripOutOfUnit ? undefined : extra.leaveTo,
        leaveAddress: stripOutOfUnit ? undefined : (extra.leaveAddress || location),
        courseName: stripOutOfUnit ? undefined : courseName,
        courseLocation: stripOutOfUnit ? undefined : extra.courseLocation,
        courseFrom: stripOutOfUnit ? undefined : extra.courseFrom,
        courseTo: stripOutOfUnit ? undefined : extra.courseTo,
        courseDuration: stripOutOfUnit ? undefined : extra.courseDuration,
        sickType: stripOutOfUnit ? undefined : extra.sickType,
        hospitalName: stripOutOfUnit ? undefined : hospitalName,
        activityHistory: Array.isArray(extra.activityHistory) ? extra.activityHistory : undefined,
        enlistmentDate: extra.enlistmentDate,
        batch: extra.batch,
        previousUnit: extra.previousUnit,
        permanentAddress: extra.permanentAddress,
        emergencyContact: extra.emergencyContact,
        diagnosis: stripOutOfUnit ? undefined : extra.diagnosis,
        admissionDate: stripOutOfUnit ? undefined : extra.admissionDate,
        reviewDate: stripOutOfUnit ? undefined : extra.reviewDate,
        comdAssignment: stripOutOfUnit ? undefined : extra.comdAssignment,
        comdFrom: stripOutOfUnit ? undefined : extra.comdFrom,
        comdTo: stripOutOfUnit ? undefined : extra.comdTo,
        comdAuthority: stripOutOfUnit ? undefined : extra.comdAuthority,
      };
    });

    return { success: true, personnel: mappedList };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
};

/**
 * Save Date-Wise Parade Record (Draft, Submitted, Confirmed, Finalized) to Supabase
 */
export const saveParadeRecordToSupabase = async (
  record: DateWiseParadeRecord
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Supabase client is not configured.' };
  }

  try {
    const row = {
      id: `parade_${record.id}`,
      date: record.date,
      battery: record.battery,
      submitted_by: record.submittedBy || record.confirmedBy || 'User',
      status: record.status,
      summary: record,
    };

    const { error } = await client
      .from('parade_records')
      .upsert([row], { onConflict: 'id' });

    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    console.warn('Failed to save parade record to Supabase:', err);
    return { success: false, error: err?.message };
  }
};

/**
 * Fetch All Parade Records from Supabase
 */
export const fetchParadeRecordsFromSupabase = async (): Promise<{
  success: boolean;
  records?: Record<string, DateWiseParadeRecord>;
  error?: string;
}> => {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Supabase client is not configured.' };
  }

  try {
    const { data, error } = await client
      .from('parade_records')
      .select('*');

    if (error) throw error;

    const recordMap: Record<string, DateWiseParadeRecord> = {};
    (data || []).forEach((row: any) => {
      if (row.id?.startsWith('duty_') || row.id?.startsWith('state_')) {
        return;
      }
      if (row.summary && typeof row.summary === 'object') {
        const rec = row.summary as DateWiseParadeRecord;
        const key = rec.id || row.id.replace('parade_', '');
        recordMap[key] = {
          ...rec,
          id: key,
          date: row.date || rec.date,
          battery: row.battery || rec.battery,
          status: row.status || rec.status,
        };
      }
    });

    return { success: true, records: recordMap };
  } catch (err: any) {
    console.warn('Failed to fetch parade records from Supabase:', err);
    return { success: false, error: err?.message };
  }
};

/**
 * Save generic app system state (settings, teams, parade points) to Supabase
 */
export const saveSystemStateToSupabase = async (
  key: string,
  data: any
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase client is not configured.' };
  try {
    const row = {
      id: `state_${key}`,
      date: new Date().toISOString().split('T')[0],
      battery: 'ALL',
      submitted_by: 'System',
      status: 'Active',
      summary: data,
    };
    const { error } = await client.from('parade_records').upsert([row], { onConflict: 'id' });
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    console.warn(`Failed to save state_${key} to Supabase:`, err);
    return { success: false, error: err?.message };
  }
};

/**
 * Fetch generic app system state from Supabase
 */
export const fetchSystemStateFromSupabase = async (
  key: string
): Promise<{ success: boolean; data?: any; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase client is not configured.' };
  try {
    const { data, error } = await client
      .from('parade_records')
      .select('*')
      .eq('id', `state_${key}`)
      .maybeSingle();
    if (error) throw error;
    return { success: true, data: data?.summary };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
};

/**
 * Save Duty Detailing Assignments and Session Status to Supabase
 */
export const saveDutyDetailingToSupabase = async (
  date: string,
  sessionType: string,
  assignments: any[],
  status: string = 'Saved',
  savedBy?: string
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Supabase client is not configured.' };
  }

  try {
    const recordId = `duty_${date}_${sessionType}`;
    const now = new Date().toISOString();
    const payload = {
      id: recordId,
      date,
      battery: 'Consolidated',
      submitted_by: savedBy || 'RSM',
      status,
      summary: {
        sessionType,
        status,
        savedBy: savedBy || 'RSM',
        savedAt: now,
        assignments,
      },
    };

    const { error } = await client
      .from('parade_records')
      .upsert([payload], { onConflict: 'id' });

    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    console.warn('Failed to save duty detailing to Supabase:', err);
    return { success: false, error: err?.message };
  }
};

/**
 * Fetch All Saved Duty Detailings from Supabase
 */
export const fetchAllDutyDetailingFromSupabase = async (): Promise<{
  success: boolean;
  records?: Array<{
    date: string;
    sessionType: string;
    assignments: any[];
    status: any;
  }>;
  error?: string;
}> => {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Supabase client is not configured.' };
  }

  try {
    const { data, error } = await client
      .from('parade_records')
      .select('*')
      .like('id', 'duty_%');

    if (error) throw error;

    const parsed = (data || []).map((row: any) => {
      const summary = row.summary || {};
      return {
        date: row.date,
        sessionType: summary.sessionType || 'morning',
        assignments: Array.isArray(summary.assignments) ? summary.assignments : [],
        status: {
          status: summary.status || row.status || 'Saved',
          savedAt: summary.savedAt || row.created_at,
          savedBy: summary.savedBy || row.submitted_by,
        },
      };
    });

    return { success: true, records: parsed };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
};

/**
 * Save / Update Personnel Activity Ledger directly in Supabase
 */
export const savePersonnelActivityToDatabase = async (
  personnelId: string,
  activityHistory: any[]
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase client is not configured.' };
  try {
    const { data: row, error: fetchErr } = await client
      .from('personnel')
      .select('status_details')
      .eq('id', personnelId)
      .maybeSingle();

    if (fetchErr) throw fetchErr;

    let extra: Record<string, any> = {};
    if (row?.status_details && typeof row.status_details === 'string' && row.status_details.trim().startsWith('{')) {
      try {
        extra = JSON.parse(row.status_details);
      } catch (e) {}
    } else if (row?.status_details && typeof row.status_details === 'string' && row.status_details.trim()) {
      extra.details = row.status_details;
    }
    extra.activityHistory = activityHistory;

    const { error: updateErr } = await client
      .from('personnel')
      .update({ status_details: JSON.stringify(extra) })
      .eq('id', personnelId);

    if (updateErr) throw updateErr;
    return { success: true };
  } catch (err: any) {
    console.warn('savePersonnelActivityToDatabase error:', err);
    return { success: false, error: err?.message };
  }
};

/**
 * Helper to detect missing Supabase table errors (PGRST205 / 42P01)
 */
const isSupabaseTableMissingError = (err: any): boolean => {
  const msg = String(err?.message || '').toLowerCase();
  const code = String(err?.code || '');
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
};

// ============================================================================
// COURSE CADRE (public.course_cadre & public.course_definitions)
// ============================================================================

export const fetchCourseCadreFromSupabase = async (): Promise<{
  success: boolean;
  records: CourseQualificationRecord[];
  tableMissing?: boolean;
  error?: string;
}> => {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, records: [], error: 'Supabase client is not configured.' };
  }

  try {
    const { data, error } = await client
      .from('course_cadre')
      .select('*')
      .order('created_at', { ascending: false })
      .range(0, 4999);

    if (error) {
      return {
        success: false,
        records: [],
        tableMissing: isSupabaseTableMissingError(error),
        error: error.message,
      };
    }

    const mapped: CourseQualificationRecord[] = (data || []).map((row: any) => ({
      id: String(row.id),
      personnelId: row.personnel_id ? String(row.personnel_id) : undefined,
      courseId: String(row.course_id || row.courseId || 'bgc'),
      courseName: String(row.course_name || row.courseName || 'Course / Cadre'),
      snkNo: String(row.snk_no || row.army_no || row.snkNo || ''),
      name: String(row.name || ''),
      rk: String(row.rk || row.rank || 'Snk'),
      battery: (normalizeBattery(row.battery || 'HQ Bty') || 'HQ Bty') as any,
      completionDate: String(row.completion_date || row.completionDate || ''),
      location: String(row.location || ''),
      grade: String(row.grade || 'Qualified'),
      authority: row.authority || '',
      remarks: row.remarks || '',
    }));

    return { success: true, records: mapped };
  } catch (err: any) {
    return {
      success: false,
      records: [],
      tableMissing: isSupabaseTableMissingError(err),
      error: err?.message || 'Failed to fetch course_cadre',
    };
  }
};

export const upsertCourseCadreToSupabase = async (
  rec: CourseQualificationRecord
): Promise<{ success: boolean; tableMissing?: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase client is not configured.' };

  try {
    const row = {
      id: rec.id,
      course_id: rec.courseId,
      course_name: rec.courseName,
      snk_no: rec.snkNo,
      name: rec.name,
      rk: rec.rk,
      battery: rec.battery,
      completion_date: rec.completionDate,
      location: rec.location,
      grade: rec.grade,
      authority: rec.authority || '',
      remarks: rec.remarks || '',
    };

    const { error } = await client.from('course_cadre').upsert([row], { onConflict: 'id' });

    if (error) {
      return {
        success: false,
        tableMissing: isSupabaseTableMissingError(error),
        error: error.message,
      };
    }
    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      tableMissing: isSupabaseTableMissingError(err),
      error: err?.message,
    };
  }
};

export const deleteCourseCadreFromSupabase = async (
  id: string
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase client is not configured.' };

  try {
    const { error } = await client.from('course_cadre').delete().eq('id', id);
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
};

export const deleteCourseCadreByCourseIdFromSupabase = async (
  courseId: string
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase client is not configured.' };

  try {
    const { error } = await client.from('course_cadre').delete().eq('course_id', courseId);
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
};

export const updateCourseCadreNameInSupabase = async (
  courseId: string,
  courseName: string
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase client is not configured.' };

  try {
    const { error } = await client
      .from('course_cadre')
      .update({ course_name: courseName })
      .eq('course_id', courseId);
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
};

export const fetchCourseDefinitionsFromSupabase = async (): Promise<{
  success: boolean;
  definitions: CourseDefinition[];
  tableMissing?: boolean;
  error?: string;
}> => {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, definitions: [], error: 'Supabase client is not configured.' };
  }

  try {
    const { data, error } = await client
      .from('course_definitions')
      .select('*')
      .order('created_at', { ascending: true });

    if (error) {
      return {
        success: false,
        definitions: [],
        tableMissing: isSupabaseTableMissingError(error),
        error: error.message,
      };
    }

    const mapped: CourseDefinition[] = (data || []).map((row: any) => ({
      id: String(row.id),
      name: String(row.name || ''),
      bengaliName: String(row.bengali_name || row.bengaliName || row.name || ''),
      shortCode: String(row.short_code || row.shortCode || ''),
      category: (row.category || 'Artillery Specialist') as CourseDefinition['category'],
      defaultDuration: String(row.default_duration || row.defaultDuration || '4 Weeks'),
      defaultLocation: String(row.default_location || row.defaultLocation || '10 Med Regimental Trg Ground'),
    }));

    return { success: true, definitions: mapped };
  } catch (err: any) {
    return {
      success: false,
      definitions: [],
      tableMissing: isSupabaseTableMissingError(err),
      error: err?.message,
    };
  }
};

export const upsertCourseDefinitionToSupabase = async (
  def: CourseDefinition
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase client is not configured.' };

  try {
    const row = {
      id: def.id,
      name: def.name,
      bengali_name: def.bengaliName,
      short_code: def.shortCode,
      category: def.category,
      default_duration: def.defaultDuration,
      default_location: def.defaultLocation,
    };
    const { error } = await client.from('course_definitions').upsert([row], { onConflict: 'id' });
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
};

export const deleteCourseDefinitionFromSupabase = async (
  id: string
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase client is not configured.' };

  try {
    const { error } = await client.from('course_definitions').delete().eq('id', id);
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
};

const COURSE_CADRE_TYPE_MAP_ID = 'course_cadre_type_map';

export const fetchCourseCadreTypesFromSupabase = async (): Promise<
  Record<string, 'course' | 'cadre'>
> => {
  const client = getSupabaseClient();
  if (!client) return {};
  try {
    const { data, error } = await client
      .from('parade_records')
      .select('summary')
      .eq('id', COURSE_CADRE_TYPE_MAP_ID)
      .maybeSingle();
    if (error || !data?.summary || typeof data.summary !== 'object') return {};
    const rawMap = (data.summary as any).typeMap || {};
    const out: Record<string, 'course' | 'cadre'> = {};
    Object.entries(rawMap).forEach(([k, v]) => {
      if (v === 'course' || v === 'cadre') out[k] = v;
    });
    return out;
  } catch {
    return {};
  }
};

export const saveCourseCadreTypesToSupabase = async (
  typeMap: Record<string, 'course' | 'cadre'>
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase client is not configured.' };
  try {
    const payload = {
      id: COURSE_CADRE_TYPE_MAP_ID,
      date: '2000-01-02',
      battery: 'ALL',
      submitted_by: 'System',
      status: 'Active',
      summary: { typeMap, updatedAt: new Date().toISOString() },
    };
    const { error } = await client
      .from('parade_records')
      .upsert([payload], { onConflict: 'id' });
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
};

// ============================================================================
// TRAINING STATE (public.trg_state)
// ============================================================================

export const fetchTrgStateFromSupabase = async (): Promise<{
  success: boolean;
  records: TrgRecord[];
  boardDefs: IpftBoardDef[];
  moduleDefs: TrgModuleDef[];
  tableMissing?: boolean;
  error?: string;
}> => {
  const client = getSupabaseClient();
  if (!client) {
    return {
      success: false,
      records: [],
      boardDefs: [],
      moduleDefs: [],
      error: 'Supabase client is not configured.',
    };
  }

  try {
    const { data, error } = await client
      .from('trg_state')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      return {
        success: false,
        records: [],
        boardDefs: [],
        moduleDefs: [],
        tableMissing: isSupabaseTableMissingError(error),
        error: error.message,
      };
    }

    const mapped: TrgRecord[] = [];
    const boardDefs: IpftBoardDef[] = [];
    const moduleDefs: TrgModuleDef[] = [];

    (data || []).forEach((row: any) => {
      if (row.snk_no === '__TRG_MODULE__' || row.grade === '__MODULE_DEF__') {
        let parsedMod: Record<string, any> = {};
        if (row.remarks && typeof row.remarks === 'string') {
          try {
            parsedMod = JSON.parse(row.remarks);
          } catch {
            parsedMod = {};
          }
        }
        const modId = String(row.module || row.name || '').trim();
        const modLabel = String(row.name || modId).trim();
        if (modId) {
          moduleDefs.push({
            defRowId: String(row.id),
            id: modId,
            label: modLabel || modId,
            full: String(row.score_details || parsedMod.full || modLabel || modId).trim(),
            title: String(parsedMod.title || modLabel || modId).trim(),
            bengaliTitle: String(parsedMod.bengaliTitle || modLabel || modId).trim(),
            description: String(parsedMod.description || 'কাস্টম প্রশিক্ষণ মডিউল').trim(),
            defaultLocation: String(row.location || '10 Med Regimental Trg Ground').trim(),
            sampleScores: String(parsedMod.sampleScores || 'Score: Standard | Qualified').trim(),
            isDefault: false,
            createdAt: row.created_at ? String(row.created_at) : undefined,
          });
        }
        return;
      }

      const meta = parseTrgMetaFromRemarks(row.remarks);
      if (row.snk_no === '__IPFT_BOARD__' || row.grade === '__BOARD_DEF__') {
        const bDate = String(row.date || '');
        const bName = meta.boardName || String(row.name || '').trim() || 'Board';
        const bModule = String(row.module || 'IPFT').trim() || 'IPFT';
        boardDefs.push({
          id: String(row.id),
          module: bModule,
          boardName: bName,
          date: bDate,
          biannual: meta.biannual || inferIpftBiannual({ date: bDate }),
          createdAt: row.created_at ? String(row.created_at) : undefined,
        });
        return;
      }

      mapped.push({
        id: String(row.id),
        personnelId: row.personnel_id ? String(row.personnel_id) : undefined,
        module: (row.module || 'RET') as TrgModuleType,
        snkNo: String(row.snk_no || row.army_no || row.snkNo || ''),
        name: String(row.name || ''),
        rk: String(row.rk || row.rank || 'Snk'),
        battery: (normalizeBattery(row.battery || 'HQ Bty') || 'HQ Bty') as any,
        grade: String(row.grade || 'Qualified'),
        scoreDetails: String(row.score_details || row.scoreDetails || ''),
        date: String(row.date || ''),
        location: String(row.location || ''),
        status: (row.status || 'Qualified') as TrgRecord['status'],
        remarks: meta.cleanRemarks,
        biannual: meta.biannual,
        boardName: meta.boardName,
      });
    });

    return { success: true, records: mapped, boardDefs, moduleDefs };
  } catch (err: any) {
    return {
      success: false,
      records: [],
      boardDefs: [],
      moduleDefs: [],
      tableMissing: isSupabaseTableMissingError(err),
      error: err?.message || 'Failed to fetch trg_state',
    };
  }
};

export const upsertTrgModuleToSupabase = async (
  mod: TrgModuleDef
): Promise<{ success: boolean; defRowId: string; tableMissing?: boolean; error?: string }> => {
  const defRowId =
    mod.defRowId || `trg-mod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, defRowId, error: 'Supabase client is not configured.' };
  }

  try {
    const row = {
      id: defRowId,
      module: mod.id.trim(),
      snk_no: '__TRG_MODULE__',
      name: mod.label.trim(),
      rk: '',
      battery: 'HQ Bty',
      grade: '__MODULE_DEF__',
      score_details: mod.full.trim(),
      date: new Date().toISOString().slice(0, 10),
      location: mod.defaultLocation.trim() || '10 Med Regimental Trg Ground',
      status: 'Pending',
      remarks: JSON.stringify({
        title: mod.title.trim(),
        bengaliTitle: mod.bengaliTitle.trim(),
        description: mod.description.trim(),
        sampleScores: mod.sampleScores.trim(),
      }),
    };

    const { error } = await client.from('trg_state').upsert([row], { onConflict: 'id' });
    if (error) {
      return {
        success: false,
        defRowId,
        tableMissing: isSupabaseTableMissingError(error),
        error: error.message,
      };
    }
    return { success: true, defRowId };
  } catch (err: any) {
    return {
      success: false,
      defRowId,
      tableMissing: isSupabaseTableMissingError(err),
      error: err?.message,
    };
  }
};

export const renameTrgModuleRecordsInSupabase = async (
  oldModuleId: string,
  newModuleId: string
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase client is not configured.' };

  try {
    const { error } = await client
      .from('trg_state')
      .update({ module: newModuleId.trim() })
      .eq('module', oldModuleId)
      .neq('snk_no', '__TRG_MODULE__');
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
};

export const deleteTrgModuleFromSupabase = async (
  moduleId: string,
  defRowId?: string,
  deleteRecords = false
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase client is not configured.' };

  try {
    if (deleteRecords) {
      const { error } = await client.from('trg_state').delete().eq('module', moduleId);
      if (error) throw error;
    } else if (defRowId) {
      const { error } = await client.from('trg_state').delete().eq('id', defRowId);
      if (error) throw error;
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
};

export const upsertIpftBoardToSupabase = async (
  board: IpftBoardDef
): Promise<{ success: boolean; tableMissing?: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase client is not configured.' };

  try {
    const targetModule = (board.module || 'IPFT').trim() || 'IPFT';
    const row = {
      id: board.id,
      module: targetModule,
      snk_no: '__IPFT_BOARD__',
      name: board.boardName.trim(),
      rk: '',
      battery: 'HQ Bty',
      grade: '__BOARD_DEF__',
      score_details: '',
      date: board.date,
      location: '',
      status: 'Pending',
      remarks: serializeTrgMetaToRemarks(
        '',
        targetModule === 'IPFT' ? board.biannual : undefined,
        board.boardName.trim()
      ),
    };

    const { error } = await client.from('trg_state').upsert([row], { onConflict: 'id' });
    if (error) {
      return {
        success: false,
        tableMissing: isSupabaseTableMissingError(error),
        error: error.message,
      };
    }
    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      tableMissing: isSupabaseTableMissingError(err),
      error: err?.message,
    };
  }
};

export const upsertTrgStateToSupabase = async (
  rec: TrgRecord
): Promise<{ success: boolean; tableMissing?: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase client is not configured.' };

  try {
    const encodedRemarks =
      rec.module === 'IPFT' || rec.module === 'RET'
        ? serializeTrgMetaToRemarks(
            rec.remarks,
            rec.module === 'IPFT' ? rec.biannual : undefined,
            rec.boardName
          )
        : (rec.remarks || '');

    const row = {
      id: rec.id,
      module: rec.module,
      snk_no: rec.snkNo,
      name: rec.name,
      rk: rec.rk,
      battery: rec.battery,
      grade: rec.grade,
      score_details: rec.scoreDetails,
      date: rec.date,
      location: rec.location,
      status: rec.status,
      remarks: encodedRemarks,
    };

    const { error } = await client.from('trg_state').upsert([row], { onConflict: 'id' });

    if (error) {
      return {
        success: false,
        tableMissing: isSupabaseTableMissingError(error),
        error: error.message,
      };
    }
    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      tableMissing: isSupabaseTableMissingError(err),
      error: err?.message,
    };
  }
};

export const deleteTrgStateFromSupabase = async (
  id: string
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase client is not configured.' };

  try {
    const { error } = await client.from('trg_state').delete().eq('id', id);
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
};

// Live interconnected Dossier reads directly from public.personnel (status_details.activityHistory),
// public.course_cadre, public.trg_state, and public.parade_records (duty_%).

// ============================================================================
// YEAR-PARTITIONED TEAM MANAGEMENT (public.teams or parade_records teams_year_*)
// Strictly reads/writes database records separated by year (saal)
// ============================================================================

export const fetchTeamsFromSupabase = async (): Promise<{
  success: boolean;
  activeTeams: any[];
  teamHistory: any[];
  deletedTeamIds: string[];
  storageMode?: string;
  error?: string;
}> => {
  // 1. Prefer server API (checks dedicated public.teams or year-partitioned teams_year_* without browser 404s)
  try {
    const res = await fetch('/api/teams');
    if (res.ok) {
      const data = await res.json();
      if (data && data.success) {
        return {
          success: true,
          activeTeams: Array.isArray(data.activeTeams) ? data.activeTeams : [],
          teamHistory: Array.isArray(data.teamHistory) ? data.teamHistory : [],
          deletedTeamIds: Array.isArray(data.deletedTeamIds) ? data.deletedTeamIds : [],
          storageMode: data.storageMode,
        };
      }
    }
  } catch {
    // Fallback to direct Supabase client below
  }

  const client = getSupabaseClient();
  if (!client) {
    return { success: false, activeTeams: [], teamHistory: [], deletedTeamIds: [], error: 'Supabase client is not configured.' };
  }

  try {
    const { data, error } = await client
      .from('parade_records')
      .select('*')
      .like('id', 'teams_year_%')
      .order('date', { ascending: false });

    if (error) throw error;

    const activeTeams: any[] = [];
    const teamHistory: any[] = [];
    const deletedSet = new Set<string>();

    (data || []).forEach((row: any) => {
      const s = row.summary || {};
      const rowYear = Number(s.year || row.date || String(row.id).replace('teams_year_', '')) || new Date().getFullYear();

      (Array.isArray(s.activeTeams) ? s.activeTeams : []).forEach((t: any) => {
        if (t && t.id && !t.isDeleted) {
          activeTeams.push({ ...t, year: Number(t.year) || rowYear });
        }
      });
      (Array.isArray(s.teamHistory) ? s.teamHistory : []).forEach((t: any) => {
        if (t && t.id) {
          teamHistory.push({ ...t, isDeleted: true, year: Number(t.year) || rowYear });
          deletedSet.add(String(t.id));
        }
      });
      (Array.isArray(s.deletedTeamIds) ? s.deletedTeamIds : []).forEach((id: string) => {
        if (id) deletedSet.add(String(id));
      });
    });

    return {
      success: true,
      activeTeams,
      teamHistory,
      deletedTeamIds: Array.from(deletedSet),
      storageMode: 'parade_records_yearly',
    };
  } catch (err: any) {
    return { success: false, activeTeams: [], teamHistory: [], deletedTeamIds: [], error: err?.message };
  }
};

export const saveTeamsByYearToSupabase = async (payload: {
  activeTeams: any[];
  teamHistory: any[];
  deletedTeamIds: string[];
}): Promise<{ success: boolean; error?: string }> => {
  try {
    const res = await fetch('/api/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.success) return { success: true };
    }
  } catch {
    // Fallback to direct Supabase client below
  }

  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase client is not configured.' };

  try {
    const resolveYear = (t: any): number =>
      Number(t?.year) ||
      (t?.createdAt ? new Date(t.createdAt).getFullYear() : new Date().getFullYear()) ||
      new Date().getFullYear();

    const byYear = new Map<number, { activeTeams: any[]; teamHistory: any[]; deletedTeamIds: string[] }>();
    const ensureBucket = (yr: number) => {
      if (!byYear.has(yr)) byYear.set(yr, { activeTeams: [], teamHistory: [], deletedTeamIds: [] });
      return byYear.get(yr)!;
    };

    (payload.activeTeams || []).forEach((t) => {
      const yr = resolveYear(t);
      ensureBucket(yr).activeTeams.push({ ...t, year: yr });
    });
    (payload.teamHistory || []).forEach((t) => {
      const yr = resolveYear(t);
      const bucket = ensureBucket(yr);
      bucket.teamHistory.push({ ...t, year: yr, isDeleted: true });
      if (!bucket.deletedTeamIds.includes(t.id)) bucket.deletedTeamIds.push(t.id);
    });

    const { data: existingRows } = await client
      .from('parade_records')
      .select('id, date')
      .like('id', 'teams_year_%');

    (existingRows || []).forEach((r: any) => {
      const yr = Number(r.date || String(r.id).replace('teams_year_', ''));
      if (yr && !byYear.has(yr)) {
        byYear.set(yr, { activeTeams: [], teamHistory: [], deletedTeamIds: [] });
      }
    });

    const rowsToUpsert = Array.from(byYear.entries()).map(([yr, bucket]) => ({
      id: `teams_year_${yr}`,
      date: String(yr),
      battery: 'ALL',
      submitted_by: 'Team Management',
      status: 'Active',
      summary: {
        year: yr,
        activeTeams: bucket.activeTeams,
        teamHistory: bucket.teamHistory,
        deletedTeamIds: bucket.deletedTeamIds,
      },
    }));

    if (rowsToUpsert.length > 0) {
      const { error } = await client.from('parade_records').upsert(rowsToUpsert, { onConflict: 'id' });
      if (error) throw error;
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
};

export const deleteTeamPermanentlyFromSupabase = async (teamId: string): Promise<{ success: boolean; error?: string }> => {
  try {
    const res = await fetch(`/api/teams/${encodeURIComponent(teamId)}`, { method: 'DELETE' });
    if (res.ok) {
      const data = await res.json();
      if (data?.success) return { success: true };
    }
  } catch {}
  return { success: false, error: 'Failed to permanently delete team' };
};

// ============================================================================
// FAMILY MAN STATE (In Living / Out Living) - Strictly Supabase Persisted
// ============================================================================

export const fetchFamilyManStateFromSupabase = async (): Promise<{
  success: boolean;
  records: FamilyManRecord[];
  error?: string;
}> => {
  const res = await fetchSystemStateFromSupabase('family_man_state');
  if (!res.success) {
    return { success: false, records: [], error: res.error };
  }
  const rawList = Array.isArray(res.data?.records) ? res.data.records : Array.isArray(res.data) ? res.data : [];
  const list = rawList.map((r: any) => ({
    ...r,
    battery: (normalizeBattery(r.battery || 'HQ Bty') || 'HQ Bty') as any,
  }));
  return { success: true, records: list };
};

export const saveFamilyManStateToSupabase = async (
  records: FamilyManRecord[]
): Promise<{ success: boolean; error?: string }> => {
  return saveSystemStateToSupabase('family_man_state', {
    records,
    updatedAt: new Date().toISOString(),
  });
};

// ============================================================================
// LEAVE MANAGEMENT (P/Lve, C/Lve, Ni Pass) - Strictly Supabase Persisted
// ============================================================================

export const fetchLeaveManagementFromSupabase = async (): Promise<{
  success: boolean;
  records: LeaveManagementRecord[];
  error?: string;
}> => {
  const res = await fetchSystemStateFromSupabase('leave_management');
  if (!res.success) {
    return { success: false, records: [], error: res.error };
  }
  const rawList = Array.isArray(res.data?.records) ? res.data.records : Array.isArray(res.data) ? res.data : [];
  const list = rawList.map((r: any) => ({
    ...r,
    battery: (normalizeBattery(r.battery || 'HQ Bty') || 'HQ Bty') as any,
  }));
  return { success: true, records: list };
};

export const saveLeaveManagementToSupabase = async (
  records: LeaveManagementRecord[]
): Promise<{ success: boolean; error?: string }> => {
  return saveSystemStateToSupabase('leave_management', {
    records,
    updatedAt: new Date().toISOString(),
  });
};

// ============================================================================
// RET STATE (Battery-wise RET Summary & Non-Attended List) - Supabase Persisted
// ============================================================================

export const fetchRetStateFromSupabase = async (): Promise<{
  success: boolean;
  statesByYear: Record<string, RetYearStateSnapshot>;
  error?: string;
}> => {
  const res = await fetchSystemStateFromSupabase('ret_state');
  if (!res.success) {
    return { success: false, statesByYear: {}, error: res.error };
  }
  const raw = res.data?.statesByYear;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return { success: true, statesByYear: raw as Record<string, RetYearStateSnapshot> };
  }
  return { success: true, statesByYear: {} };
};

export const saveRetStateToSupabase = async (
  statesByYear: Record<string, RetYearStateSnapshot>
): Promise<{ success: boolean; error?: string }> => {
  return saveSystemStateToSupabase('ret_state', {
    statesByYear,
    updatedAt: new Date().toISOString(),
  });
};

export const fetchIpftStateFromSupabase = async (): Promise<{
  success: boolean;
  statesByKey: Record<string, IpftBiannualStateSnapshot>;
  error?: string;
}> => {
  const res = await fetchSystemStateFromSupabase('ipft_state');
  if (!res.success) {
    return { success: false, statesByKey: {}, error: res.error };
  }
  const raw = res.data?.statesByKey;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return { success: true, statesByKey: raw as Record<string, IpftBiannualStateSnapshot> };
  }
  return { success: true, statesByKey: {} };
};

export const saveIpftStateToSupabase = async (
  statesByKey: Record<string, IpftBiannualStateSnapshot>
): Promise<{ success: boolean; error?: string }> => {
  return saveSystemStateToSupabase('ipft_state', {
    statesByKey,
    updatedAt: new Date().toISOString(),
  });
};

export const fetchSpdMarchStateFromSupabase = async (): Promise<{
  success: boolean;
  statesByYear: Record<string, SpdMarchYearStateSnapshot>;
  error?: string;
}> => {
  const res = await fetchSystemStateFromSupabase('spd_march_state');
  if (!res.success) {
    return { success: false, statesByYear: {}, error: res.error };
  }
  const raw = res.data?.statesByYear;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return { success: true, statesByYear: raw as Record<string, SpdMarchYearStateSnapshot> };
  }
  return { success: true, statesByYear: {} };
};

export const saveSpdMarchStateToSupabase = async (
  statesByYear: Record<string, SpdMarchYearStateSnapshot>
): Promise<{ success: boolean; error?: string }> => {
  return saveSystemStateToSupabase('spd_march_state', {
    statesByYear,
    updatedAt: new Date().toISOString(),
  });
};

export interface DossierDutyRecord {
  id: string;
  date: string;
  sessionType: string;
  dutyName: string;
  category: string;
  location?: string;
  dutyTime?: string;
  weaponOrAmmo?: string;
  remarks?: string;
  assignedBy?: string;
}

export interface PersonnelDossierSupabaseResult {
  courses: CourseQualificationRecord[];
  trainings: TrgRecord[];
  activities: ServiceActivityRecord[];
  duties: DossierDutyRecord[];
  freshActivityHistory?: ServiceActivityRecord[];
  tablesMissing: {
    courseCadre: boolean;
    trgState: boolean;
    personnelActivities: boolean;
  };
}

export const fetchPersonnelDossierFromSupabase = async (
  personnelId: string,
  snkNo: string
): Promise<PersonnelDossierSupabaseResult> => {
  const client = getSupabaseClient();
  const emptyResult: PersonnelDossierSupabaseResult = {
    courses: [],
    trainings: [],
    activities: [],
    duties: [],
    tablesMissing: {
      courseCadre: false,
      trgState: false,
      personnelActivities: false,
    },
  };
  if (!client) return emptyResult;

  const cleanId = (personnelId || '').trim();
  const cleanSnk = (snkNo || '').trim();

  const [courseRes, trgRes, dutyRes, personRes, leaveRes] = await Promise.all([
    cleanSnk
      ? client.from('course_cadre').select('*').ilike('snk_no', cleanSnk).order('created_at', { ascending: false })
      : Promise.resolve({ data: [], error: null } as any),
    cleanSnk
      ? client.from('trg_state').select('*').ilike('snk_no', cleanSnk).order('created_at', { ascending: false })
      : Promise.resolve({ data: [], error: null } as any),
    client.from('parade_records').select('*').like('id', 'duty_%').order('date', { ascending: false }),
    cleanId
      ? client.from('personnel').select('id, status_details').eq('id', cleanId).maybeSingle()
      : cleanSnk
      ? client.from('personnel').select('id, status_details').ilike('army_no', cleanSnk).maybeSingle()
      : Promise.resolve({ data: null, error: null } as any),
    fetchLeaveManagementFromSupabase().catch(() => ({ success: false, records: [] as LeaveManagementRecord[] })),
  ]);

  const courses: CourseQualificationRecord[] = (courseRes.data || []).map((row: any) => ({
    id: String(row.id),
    personnelId: cleanId || undefined,
    courseId: String(row.course_id || 'bgc'),
    courseName: String(row.course_name || 'Course / Cadre'),
    snkNo: String(row.snk_no || ''),
    name: String(row.name || ''),
    rk: String(row.rk || 'Snk'),
    battery: (normalizeBattery(row.battery || 'HQ Bty') || 'HQ Bty') as any,
    completionDate: String(row.completion_date || ''),
    location: String(row.location || ''),
    grade: String(row.grade || 'Qualified'),
    authority: row.authority || '',
    remarks: row.remarks || '',
  }));

  const trainings: TrgRecord[] = (trgRes.data || [])
    .filter(
      (row: any) =>
        row.snk_no !== '__IPFT_BOARD__' &&
        row.grade !== '__BOARD_DEF__' &&
        row.snk_no !== '__TRG_MODULE__' &&
        row.grade !== '__MODULE_DEF__'
    )
    .map((row: any) => {
      const meta = parseTrgMetaFromRemarks(row.remarks);
      return {
        id: String(row.id),
        personnelId: cleanId || undefined,
        module: (row.module || 'RET') as TrgModuleType,
        snkNo: String(row.snk_no || ''),
        name: String(row.name || ''),
        rk: String(row.rk || 'Snk'),
        battery: (normalizeBattery(row.battery || 'HQ Bty') || 'HQ Bty') as any,
        grade: String(row.grade || 'Qualified'),
        scoreDetails: String(row.score_details || ''),
        date: String(row.date || ''),
        location: String(row.location || ''),
        status: (row.status || 'Qualified') as TrgRecord['status'],
        remarks: meta.cleanRemarks,
        biannual: meta.biannual,
        boardName: meta.boardName,
      };
    });

  const duties: DossierDutyRecord[] = [];
  const lowerId = cleanId.toLowerCase();
  const lowerSnk = cleanSnk.toLowerCase();
  (dutyRes.data || []).forEach((row: any) => {
    const summary = row.summary || {};
    const assignments = Array.isArray(summary.assignments) ? summary.assignments : [];
    assignments.forEach((a: any) => {
      const aId = String(a.personnelId || '').trim().toLowerCase();
      const aSnk = String(a.snkNo || '').trim().toLowerCase();
      if ((lowerId && aId === lowerId) || (lowerSnk && aSnk === lowerSnk)) {
        duties.push({
          id: String(a.id || `${row.id}_${a.dutyName}`),
          date: String(a.date || row.date || ''),
          sessionType: String(a.sessionType || summary.sessionType || 'Morning'),
          dutyName: String(a.dutyName || 'Regimental Duty'),
          category: String(a.category || 'Duty'),
          location: a.location || undefined,
          dutyTime: a.dutyTime || undefined,
          weaponOrAmmo: a.weaponOrAmmo || undefined,
          remarks: a.remarks || undefined,
          assignedBy: a.assignedBy || summary.savedBy || row.submitted_by || undefined,
        });
      }
    });
  });

  let freshActivityHistory: ServiceActivityRecord[] | undefined = undefined;
  if (personRes?.data?.status_details && typeof personRes.data.status_details === 'string' && personRes.data.status_details.trim().startsWith('{')) {
    try {
      const extra = JSON.parse(personRes.data.status_details);
      if (Array.isArray(extra.activityHistory)) {
        freshActivityHistory = extra.activityHistory;
      }
    } catch {}
  }

  // Merge Leave Management records (P/Lve, C/Lve, Ni Pass) directly for this soldier
  const leaveActivities: ServiceActivityRecord[] = [];
  const existingActs = freshActivityHistory || [];
  (leaveRes?.records || []).forEach((rec) => {
    const rId = String(rec.personnelId || '').trim().toLowerCase();
    const rSnk = String(rec.snkNo || '').trim().toLowerCase();
    const matches = (lowerId && rId === lowerId) || (lowerSnk && rSnk === lowerSnk);
    if (!matches || rec.status === 'Cancelled') return;

    const alreadyInHistory = existingActs.some(
      (a) =>
        (rec.activityId && a.id === rec.activityId) ||
        (a.type === 'Leave' && a.subType === rec.leaveType && a.startDate === rec.startDate)
    );
    if (!alreadyInHistory) {
      leaveActivities.push({
        id: rec.activityId || rec.id,
        type: 'Leave',
        subType: rec.leaveType,
        title:
          rec.leaveType === 'Ni Pass'
            ? 'Night Pass (নাইট পাস)'
            : rec.leaveType === 'C/Lve'
            ? 'Casual Leave (নৈমিত্তিক ছুটি)'
            : 'Privilege Leave (বাৎসরিক ছুটি)',
        startDate: rec.startDate,
        endDate: rec.endDate,
        durationDays: rec.durationDays,
        location: rec.addressOrDestination,
        authority: rec.authority,
        remarks: rec.remarks,
        status: rec.status === 'Active' ? 'Active' : 'Completed',
        recordedAt: rec.recordedAt,
        recordedBy: rec.recordedBy || 'Leave Management',
        sourceTable: 'out_of_unit',
        sourceId: rec.id,
      });
    }
  });

  return {
    courses,
    trainings,
    activities: [...leaveActivities, ...(freshActivityHistory || [])],
    duties,
    freshActivityHistory,
    tablesMissing: {
      courseCadre: Boolean(courseRes.error && isSupabaseTableMissingError(courseRes.error)),
      trgState: Boolean(trgRes.error && isSupabaseTableMissingError(trgRes.error)),
      personnelActivities: false,
    },
  };
};

/**
 * SQL Schema DDL for Course Cadre & Trg State Tables
 */
export const getCourseAndTrgSchemaSql = (): string => {
  return `-- =========================================================================
-- 10 MEDIUM REGIMENT ARTILLERY - COURSE CADRE & TRAINING STATE TABLES
-- =========================================================================

-- 1. Course & Cadre Qualification Records Table
create table if not exists public.course_cadre (
  id text primary key,
  course_id text not null,
  course_name text not null,
  snk_no text not null,
  name text not null,
  rk text not null default 'Snk',
  battery text not null default 'HQ Bty',
  completion_date text,
  location text,
  grade text default 'Qualified',
  authority text,
  remarks text,
  created_at timestamp with time zone default now()
);

create index if not exists idx_course_cadre_course_id on public.course_cadre (course_id);
create index if not exists idx_course_cadre_snk_no on public.course_cadre (snk_no);

-- 2. Course Definitions Catalog (Optional custom courses)
create table if not exists public.course_definitions (
  id text primary key,
  name text not null,
  bengali_name text,
  short_code text,
  category text default 'Artillery Specialist',
  default_duration text default '4 Weeks',
  default_location text default '10 Med Regimental Trg Ground',
  created_at timestamp with time zone default now()
);

-- 3. Training State Records Table (RET, IPFT, Gren Firing, Firing)
create table if not exists public.trg_state (
  id text primary key,
  module text not null,
  snk_no text not null,
  name text not null,
  rk text not null default 'Snk',
  battery text not null default 'HQ Bty',
  grade text,
  score_details text,
  date text,
  location text,
  status text default 'Qualified',
  remarks text,
  created_at timestamp with time zone default now()
);

create index if not exists idx_trg_state_module on public.trg_state (module);
create index if not exists idx_trg_state_snk_no on public.trg_state (snk_no);

-- 4. Enable RLS & Access Policies
alter table public.course_cadre enable row level security;
alter table public.course_definitions enable row level security;
alter table public.trg_state enable row level security;

drop policy if exists "Allow all access to course_cadre" on public.course_cadre;
create policy "Allow all access to course_cadre" on public.course_cadre for all using (true) with check (true);

drop policy if exists "Allow all access to course_definitions" on public.course_definitions;
create policy "Allow all access to course_definitions" on public.course_definitions for all using (true) with check (true);

drop policy if exists "Allow all access to trg_state" on public.trg_state;
create policy "Allow all access to trg_state" on public.trg_state for all using (true) with check (true);

-- 5. Year-Partitioned Teams Table (Team Management by Year / Saal)
create table if not exists public.teams (
  id text primary key,
  name text not null,
  year integer not null default 2026,
  description text,
  member_ids jsonb not null default '[]'::jsonb,
  snapshot_members jsonb,
  is_deleted boolean default false,
  created_by text,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone,
  deleted_at timestamp with time zone,
  deleted_by text
);

create index if not exists idx_teams_year on public.teams (year desc);
alter table public.teams enable row level security;
drop policy if exists "Allow all access to teams" on public.teams;
create policy "Allow all access to teams" on public.teams for all using (true) with check (true);
`;
};

/**
 * SQL Schema DDL Generator for Supabase SQL Editor
 */
export const getSupabaseSchemaSql = (): string => {
  return `-- =========================================================================
-- 10 MEDIUM REGIMENT ARTILLERY - SUPABASE POSTGRESQL SCHEMA
-- Paste and run this script in the Supabase SQL Editor (supabase.com/dashboard)
-- =========================================================================

-- 1. Authorized Users (Strict Gmail Whitelist & Roles)
create table if not exists public.authorized_users (
  id text primary key,
  email text not null unique,
  name text not null,
  rank text not null default 'Capt',
  role text not null default 'Offr',
  assigned_battery text not null default 'HQ Bty',
  is_approved boolean default true,
  approved_by text default 'Master Admin',
  approved_at timestamp with time zone default now(),
  created_at timestamp with time zone default now()
);

-- Index for fast whitelist authentication checks
create index if not exists idx_auth_users_email on public.authorized_users (lower(email));

-- 2. Master Personnel (605 Soldiers & Officers)
create table if not exists public.personnel (
  id text primary key,
  army_no text not null,
  rank text not null,
  name text not null,
  battery text not null,
  trade text default 'Gnr',
  parade_status text default 'Present',
  status_details text,
  medical_category text default 'AYE',
  contact_no text,
  blood_group text,
  created_at timestamp with time zone default now()
);

create index if not exists idx_personnel_armyno on public.personnel (army_no);

create index if not exists idx_personnel_bty on public.personnel (battery);
create index if not exists idx_personnel_status on public.personnel (parade_status);

-- 3. Daily Parade Records (State by Date & Battery)
create table if not exists public.parade_records (
  id text primary key,
  date text not null,
  battery text not null,
  submitted_by text,
  status text default 'SUBMITTED',
  summary jsonb,
  created_at timestamp with time zone default now()
);

create index if not exists idx_parade_date on public.parade_records (date);

-- 4. Enable Row Level Security (RLS) & Public Read/Write for Authenticated App Service
alter table public.authorized_users enable row level security;
alter table public.personnel enable row level security;
alter table public.parade_records enable row level security;

-- Simple Access Policies (Allow read/write with anon key or authenticated user)
create policy "Allow all access to authorized_users" on public.authorized_users for all using (true) with check (true);
create policy "Allow all access to personnel" on public.personnel for all using (true) with check (true);
create policy "Allow all access to parade_records" on public.parade_records for all using (true) with check (true);

-- Insert Initial Master Admin
insert into public.authorized_users (id, email, name, rank, role, assigned_battery, is_approved, approved_by)
values 
  ('owner_admin', 'mdraiyan1512@gmail.com', 'Master Admin', 'Major', 'Admin', 'HQ Bty', true, 'System Bootstrap'),
  ('regt_admin', 'int10med2026@gmail.com', 'Regimental HQ Admin', 'Capt', 'Admin', 'HQ Bty', true, 'System Bootstrap')
on conflict (email) do nothing;

${getCourseAndTrgSchemaSql()}
`;
};
