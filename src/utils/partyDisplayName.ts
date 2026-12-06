type NamedParty = { name_english: string; name_tamil?: string; nickname?: string | null };

export const getPartyDisplayName = (
  party: NamedParty,
  getDisplayName: (party: NamedParty) => string,
): string => party.nickname?.trim() || getDisplayName(party);
