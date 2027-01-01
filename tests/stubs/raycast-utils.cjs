module.exports = {
  showFailureToast: async () => undefined,
  showSuccessToast: async () => undefined,
  useLocalStorage: () => [undefined, async () => undefined],
  useFetch: () => ({ data: undefined, isLoading: false, error: undefined, revalidate: async () => undefined }),
};
