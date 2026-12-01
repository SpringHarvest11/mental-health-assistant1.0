import service from '@/utils/request'

export function login(data) {
    return service.post('/user/login', data)
}


export function categoryTree() {
    return service.get('/knowledge/category/tree')
}

export function articlePage(params) {
     return service.get('/knowledge/article/page', { params })
}

export function uploadPolicy(data) {
    return service.post('/file/upload/policy', data)
}

export function uploadConfirm(data) {
    return service.post('/file/upload/confirm', data)
}

export async function uploadFile(file, businessInfo) {
    const policy = await uploadPolicy({
        fileName: file.name,
        businessType: 'ARTICLE',
        businessId: businessInfo.businessId,
        businessField: 'cover'
    })
    if (!policy?.key) {
        throw new Error(policy?.data?.msg || '获取上传凭证失败')
    }

    const formData = new FormData()
    formData.append('key', policy.key)
    formData.append('policy', policy.policy)
    formData.append('OSSAccessKeyId', policy.accessKeyId)
    formData.append('signature', policy.signature)
    formData.append('success_action_status', '200')
    formData.append('Content-Type', policy.contentType)
    // OSS 要求 file 字段放在最后
    formData.append('file', file)

    // 直传 OSS，不能走 axios 实例（baseURL 和 token 都是给后端用的）
    const res = await fetch(policy.host, { method: 'POST', body: formData })
    if (!res.ok) {
        const text = await res.text()
        throw new Error(`OSS 上传失败(${res.status})：${text.slice(0, 200)}`)
    }

    const result = await uploadConfirm({
        key: policy.key,
        originalName: file.name,
        businessType: 'ARTICLE',
        businessId: businessInfo.businessId,
        businessField: 'cover'
    })
    if (!result?.filePath) {
        throw new Error(result?.data?.msg || '上传确认失败')
    }
    return result
}


export function createArticle(data) {
    return service.post('/knowledge/article', data)
}

export function getArticleDetail(id) {
    return service.get(`/knowledge/article/${id}`)
}


export function updateArticle(id, data) {
    return service.put(`/knowledge/article/${id}`, data)
}

export function changeArticleStatus(id, data) {
    return service.put(`/knowledge/article/${id}/status`, data)
}

export function deleteArticle(id) {
    return service.delete(`/knowledge/article/${id}`)
}

export function getConsultationPage(params) {
    return service.get('/psychological-chat/sessions', { params })
}

export function getSessionDetail(sessionId) {
    return service.get(`/psychological-chat/sessions/${sessionId}/messages`)
}

export function getEmotionalPage(params) {
    return service.get('/emotion-diary/admin/page', { params })
}

export function deleteEmotional(id) {
    return service.delete(`/emotion-diary/admin/${id}`)
}

export function getAnalyticsOverview() {
    return service.get(`/data-analytics/overview`)
}

export function logout() {
    return service.post('/user/logout')
}