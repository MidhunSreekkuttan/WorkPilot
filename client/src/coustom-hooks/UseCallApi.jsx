import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import AxiosInstance from '../configs/AxiosInstance'

export const useFetchApi = (queryKey, url, options = {}) => {

    return useQuery({
        queryKey: Array.isArray(queryKey) ? queryKey : [queryKey],
        queryFn: async () => await AxiosInstance.get(url),
        ...options,
    })
}

const resolveInvalidateKeys = (invalidateKeys, data, variables, context) => {
    const raw =
        typeof invalidateKeys === 'function'
            ? invalidateKeys(data, variables, context)
            : invalidateKeys
    if (!Array.isArray(raw)) return []
    return raw
        .filter(Boolean)
        .map((key) => (Array.isArray(key) ? key : [key]))
}

export const useMutateApi = (mutationFunction, options = {}) => {
    const queryClient = useQueryClient()
    const {
        invalidateKeys,
        invalidateAll = false,
        refetchType = 'active',
        onSuccess,
        ...restOptions
    } = options

    return useMutation({
        mutationFn: mutationFunction,
        ...restOptions,
        onSuccess: async (data, variables, context) => {
            if (typeof onSuccess === 'function') {
                await onSuccess(data, variables, context)
            }

            if (invalidateAll) {
                await queryClient.invalidateQueries({ refetchType })
                return
            }

            const keys = resolveInvalidateKeys(
                invalidateKeys,
                data,
                variables,
                context
            )
            if (keys.length > 0) {
                await Promise.all(
                    keys.map((queryKey) =>
                        queryClient.invalidateQueries({
                            queryKey,
                            refetchType,
                        })
                    )
                )
            }
        },
    })
}