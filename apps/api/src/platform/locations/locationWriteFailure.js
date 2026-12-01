/** Safe operational conflicts from database lifecycle guards. Codex, 2026-10-02. */
const messages = {
    LOCATION_CLOSING: 'This location is closing. New commitments and charge/item changes are blocked. Finish existing obligations only.',
    LOCATION_INACTIVE: 'This location is inactive. Operational changes are blocked.',
    LOCATION_TRANSFER_REQUIRED: 'Changing a commitment location requires a recorded transfer workflow.',
    RECORD_DELETION_DISABLED: 'Deletion is disabled to preserve credits, obligations and financial history.',
};

/** Return true after sending a known safe conflict, false for an unrelated database failure. */
export function locationWriteFailure(error, res) {
    if (!Object.hasOwn(messages, error?.message)) return false;
    res.status(409).json({ error: messages[error.message], code: error.message });
    return true;
}
