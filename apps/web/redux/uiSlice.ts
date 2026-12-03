import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

interface UiState {
  /** Desktop: sidebar expanded (hover) vs. icon rail. */
  sidebarOpen: boolean;
  /** Phones / tablets: sidebar drawer open over the page. */
  mobileNavOpen: boolean;
}

const initialState: UiState = {
  sidebarOpen: false,
  mobileNavOpen: false,
};

const uiSlice = createSlice({
  name: "ui",
  initialState,
  reducers: {
    setSidebarOpen(state, action: PayloadAction<boolean>) {
      state.sidebarOpen = action.payload;
    },
    setMobileNavOpen(state, action: PayloadAction<boolean>) {
      state.mobileNavOpen = action.payload;
    },
  },
});

export const { setSidebarOpen, setMobileNavOpen } = uiSlice.actions;
export default uiSlice.reducer;
