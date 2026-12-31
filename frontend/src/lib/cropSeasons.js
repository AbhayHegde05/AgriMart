// Crop season calendar for the farmer dashboard planner (pure, tested).
// Months are 1-12 (Jan..Dec), based on common Karnataka/Indian seasons.
export const CROP_SEASONS = [
  { crop: 'Tomato', sowing: [6, 7, 11, 12], harvest: [9, 10, 1, 2] },
  { crop: 'Onion', sowing: [10, 11], harvest: [3, 4, 5] },
  { crop: 'Potato', sowing: [10, 11], harvest: [1, 2, 3] },
  { crop: 'Rice', sowing: [6, 7], harvest: [10, 11] },
  { crop: 'Wheat', sowing: [11, 12], harvest: [4, 5] },
  { crop: 'Maize', sowing: [6, 7, 11], harvest: [9, 10, 2] },
  { crop: 'Ragi', sowing: [6, 7], harvest: [10, 11] },
  { crop: 'Groundnut', sowing: [6, 7], harvest: [10, 11] },
  { crop: 'Chilli', sowing: [6, 7, 12], harvest: [9, 10, 1, 2] },
  { crop: 'Banana', sowing: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], harvest: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
  { crop: 'Mango', sowing: [], harvest: [4, 5, 6] },
  { crop: 'Coconut', sowing: [], harvest: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
  { crop: 'Sugarcane', sowing: [2, 3, 10, 11], harvest: [12, 1, 2, 3] },
  { crop: 'Cotton', sowing: [5, 6, 7], harvest: [10, 11, 12] },
  { crop: 'Soybean', sowing: [6, 7], harvest: [9, 10] },
]

export function cropsInSeason(month) {
  const m = ((Math.trunc(month) - 1 + 12) % 12) + 1
  return {
    sowingNow: CROP_SEASONS.filter((c) => c.sowing.includes(m)).map((c) => c.crop),
    harvestingNow: CROP_SEASONS.filter((c) => c.harvest.includes(m)).map((c) => c.crop),
  }
}
