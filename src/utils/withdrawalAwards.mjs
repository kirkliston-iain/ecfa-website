// South East Saints withdrew at 23:01 on 4 December 2026.
// Keep these official awards in tables, but never present them as played matches.
export const withdrawalAwardIds = ["34e00c4c-4818-4ad8-885c-47e7e9f930c7", "a570904f-b558-4136-8531-0385d1044421", "036ca451-61d7-48fa-896c-8af945e0db81", "07e36260-e7ed-4ad8-9d80-c44edd1e1020", "93d72c1a-92ac-4c4f-ba50-fccfc8aaad02", "7926eb77-cb3d-45de-923f-da259c0c85a0", "da91ef2e-e345-4027-8b5e-5f97e45f80c7", "b005679a-77c0-4cb8-b516-d33300a80af1", "5add23fd-5588-4510-92b6-f24447724394", "212bc1c8-0346-4048-857e-e80d4e9d031d", "abba4904-5667-4424-b07f-afae384cce2a", "abfb05fe-3620-46b2-8352-76b3aae48623", "7af9c41a-2652-4940-938c-2ba8a19946d6", "04d4d654-0141-4753-ba06-28d9ef9da4d7", "ed687817-fe86-469f-86c0-844f132d2ea9"]
const awards = new Set(withdrawalAwardIds)
export const isWithdrawalAward = fixture => awards.has(fixture.id)
export const isPublicMatch = fixture => !isWithdrawalAward(fixture)
export const tableFixtureFilter = `hidden_from_public.eq.false,id.in.(${withdrawalAwardIds.join(",")})`
