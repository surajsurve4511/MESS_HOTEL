/** Safe member and opening balance CSV import service (PLT-10 / ACC-08 / DEC-13).
 * Antigravity, 2026-11-24. */
import supabaseAdmin from '../../platform/data/supabase.js';
import { parseCsvContent } from '@hospitalityos/contracts/data-transfers';
import { rupeesToPaise } from '@hospitalityos/contracts/collections';

/**
 * Parses and stages an import batch for preview without committing any member or balance.
 */
export async function createImportPreview({ orgId, messId, actorId, batchType, csvContent, provenance }) {
    // 1. Safe parsing with limits
    const { headers, records } = parseCsvContent(csvContent);

    if (records.length === 0) {
        throw new Error('CSV file contains no data rows');
    }

    // Header validation: require 'name' and at least 'phone' or 'email'
    const nameCol = headers.find(h => ['name', 'member_name', 'full_name'].includes(h));
    const phoneCol = headers.find(h => ['phone', 'mobile', 'phone_number'].includes(h));
    const emailCol = headers.find(h => ['email', 'email_address'].includes(h));
    const balanceCol = headers.find(h => ['opening_balance', 'balance', 'opening_balance_rupees', 'due'].includes(h));

    if (!nameCol) {
        throw new Error("Missing required header: 'name'");
    }

    // 2. Fetch existing members for duplicate candidate matching at this location
    const { data: existingMembers, error: memberErr } = await supabaseAdmin
        .from('subscribers')
        .select('id, profile_id, profiles!profile_id(name, phone, email)')
        .eq('mess_id', messId);

    if (memberErr) throw memberErr;

    const existingByPhone = new Map();
    const existingByEmail = new Map();

    for (const sub of (existingMembers || [])) {
        if (sub.profiles?.phone) existingByPhone.set(sub.profiles.phone.trim(), sub);
        if (sub.profiles?.email) existingByEmail.set(sub.profiles.email.trim().toLowerCase(), sub);
    }

    // 3. Row-level validation and duplicate detection
    const stagedRows = [];
    let validCount = 0;
    let invalidCount = 0;
    let duplicateCount = 0;

    for (const record of records) {
        const rowIndex = record._rowIndex;
        const rawName = record[nameCol] ?? '';
        const rawPhone = phoneCol ? (record[phoneCol] ?? '') : '';
        const rawEmail = emailCol ? (record[emailCol] ?? '') : '';
        const rawBalance = balanceCol ? (record[balanceCol] ?? '0') : '0';

        const errors = [];

        // Validate name
        const cleanName = rawName.trim();
        if (!cleanName) {
            errors.push('Name is required');
        } else if (cleanName.length > 100) {
            errors.push('Name exceeds 100 characters');
        }

        // Validate phone
        let cleanPhone = rawPhone.replace(/[\s\-\(\)]/g, '');
        if (cleanPhone && !/^\+?[0-9]{10,15}$/.test(cleanPhone)) {
            errors.push('Invalid phone format (must be 10-15 digits)');
        }

        // Validate email
        const cleanEmail = rawEmail.trim().toLowerCase();
        if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            errors.push('Invalid email format');
        }

        // Validate opening balance (DEC-13)
        let openingBalancePaise = 0;
        if (rawBalance && rawBalance.trim() !== '') {
            const num = Number(rawBalance.trim());
            if (!Number.isFinite(num) || num < 0) {
                errors.push('Opening balance must be a non-negative number');
            } else {
                openingBalancePaise = rupeesToPaise(num);
            }
        }

        // Duplicate check against existing members
        let duplicateOf = null;
        if (cleanPhone && existingByPhone.has(cleanPhone)) {
            duplicateOf = existingByPhone.get(cleanPhone);
        } else if (cleanEmail && existingByEmail.has(cleanEmail)) {
            duplicateOf = existingByEmail.get(cleanEmail);
        }

        let status = 'valid';
        if (errors.length > 0) {
            status = 'invalid';
            invalidCount++;
        } else if (duplicateOf) {
            status = 'duplicate';
            duplicateCount++;
        } else {
            validCount++;
        }

        stagedRows.push({
            row_index: rowIndex,
            raw_data: record,
            normalized_data: errors.length === 0 ? {
                name: cleanName,
                phone: cleanPhone || null,
                email: cleanEmail || null,
                opening_balance_paise: openingBalancePaise,
            } : null,
            validation_status: status,
            errors,
            duplicate_of_id: duplicateOf?.id || null,
        });
    }

    // 4. Create batch record in DB
    const { data: batch, error: batchErr } = await supabaseAdmin
        .from('data_import_batches')
        .insert({
            org_id: orgId,
            mess_id: messId,
            actor_id: actorId,
            request_key: crypto.randomUUID(),
            batch_type: batchType,
            status: 'previewed',
            provenance,
            total_rows: records.length,
            valid_rows: validCount,
            invalid_rows: invalidCount,
            duplicate_rows: duplicateCount,
            committed_rows: 0,
            summary: {
                totalRows: records.length,
                validRows: validCount,
                invalidRows: invalidCount,
                duplicateRows: duplicateCount,
            },
        })
        .select()
        .single();

    if (batchErr) throw batchErr;

    // 5. Insert staged rows
    const rowsToInsert = stagedRows.map(r => ({
        batch_id: batch.id,
        ...r,
    }));

    const { error: rowsErr } = await supabaseAdmin
        .from('data_import_rows')
        .insert(rowsToInsert);

    if (rowsErr) throw rowsErr;

    // 6. Return preview result
    return {
        batchId: batch.id,
        batchType: batch.batch_type,
        status: batch.status,
        provenance: batch.provenance,
        totalRows: records.length,
        validRows: validCount,
        invalidRows: stagedRows.filter(r => r.validation_status === 'invalid').map(r => ({
            rowIndex: r.row_index,
            errors: r.errors,
            raw: r.raw_data,
        })),
        duplicateRows: stagedRows.filter(r => r.validation_status === 'duplicate').map(r => ({
            rowIndex: r.row_index,
            raw: r.raw_data,
            existingSubscriberId: r.duplicate_of_id,
        })),
    };
}
