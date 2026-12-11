import { describe, expect, it } from "vitest";
import { debrisYards, isDebrisWork, mulchColor, splitName, teamSizeForYards, toSchedulerJob } from "./jobberMapping.mjs";

const line = (fields) => ({ category: "other", name: "", description: null, quantity: 1, expected_man_hours: 0, mulch_color: null, ...fields });

const job = (overrides = {}) => ({
    id: "uuid-1",
    jobber_job_id: "Z2lk",
    sum_expected_man_hours: 33,
    expected_crew_size: 4,
    input_snapshot: { mulchColor: "organic" },
    lineItems: [
        line({ category: "mulch", name: "Mulch", quantity: 15, expected_man_hours: 18, description: "15 yards of organic mulch" }),
        line({ category: "edging", name: "Edging", quantity: 198, expected_man_hours: 2 }),
        line({ category: "prep", name: "Bed Cleanout", quantity: 13, expected_man_hours: 13 }),
    ],
    ...overrides,
});

describe("Jobber -> scheduler job", () => {
    it("takes man-hours from the job row, not the line items", () => {
        const mapped = toSchedulerJob(job({ sum_expected_man_hours: 30 }));
        expect(mapped.manHours).toBe(30); // lines add up to 33
    });

    it("sums mulch yards and flags jobs over 12 yd for delivery", () => {
        expect(toSchedulerJob(job()).mulchYards).toBe(15);
        expect(toSchedulerJob(job()).requiresDelivery).toBe(true);
        const twelve = job({ lineItems: [line({ category: "mulch", quantity: 12 })] });
        expect(toSchedulerJob(twelve).requiresDelivery).toBe(false);
    });

    it("counts half a yard of debris per man-hour of cleanout, trimming or removal", () => {
        expect(debrisYards(job())).toBe(6.5);
        const mixed = job({
            lineItems: [
                line({ category: "other", name: "Bush Trimming (back of house)", expected_man_hours: 2 }),
                line({ category: "other", name: "Chainsaw fallen arborvitae", expected_man_hours: 3 }),
                line({ category: "other", name: "Snapshot Application", expected_man_hours: 4 }),
            ],
        });
        expect(debrisYards(mixed)).toBe(2.5);
    });

    it("never treats mulch or edging labor as debris", () => {
        expect(isDebrisWork(line({ category: "mulch", description: "debris removal then mulch" }))).toBe(false);
        expect(isDebrisWork(line({ category: "edging" }))).toBe(false);
    });

    it("finds the color on the line, then the quote form, then the description", () => {
        expect(mulchColor(job())).toBe("organic");
        expect(mulchColor(job({ input_snapshot: null }))).toBe("organic");
        const onLine = job({ lineItems: [line({ category: "mulch", mulch_color: "Black", description: "5 yards of brown mulch" })] });
        expect(mulchColor(onLine)).toBe("black");
        expect(mulchColor(job({ input_snapshot: null, lineItems: [line({ category: "mulch" })] }))).toBeNull();
    });

    it("sizes the recommended team from mulch yards", () => {
        expect([1, 3, 4, 6, 7, 10, 11, 15, 16, 21].map(teamSizeForYards)).toEqual([2, 2, 3, 3, 4, 4, 5, 5, 6, 6]);
    });

    it("splits names with stray spaces", () => {
        expect(splitName("Cindy  DeCandido")).toEqual({ firstName: "Cindy", lastName: "DeCandido" });
        expect(splitName("Holly Micolochick Steurer")).toEqual({ firstName: "Holly", lastName: "Micolochick Steurer" });
    });
});
