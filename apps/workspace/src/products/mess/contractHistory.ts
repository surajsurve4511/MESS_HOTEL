import type { ContractHistoryEntry } from './FixedContractHistory'

export function cancellationOf(contract:ContractHistoryEntry) {
  const raw=contract.member_contract_cancellations;return Array.isArray(raw)?raw[0]:raw
}
