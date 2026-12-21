export class PagedDataDTO<Data> {
  page?: number
  pageSize?: number
  totalPages?: number
  totalElements: number
  data: Data[]

  constructor(data: Data[], page: number | undefined, pageSize: number | undefined, totalElements: number) {
    this.data = data
    this.totalElements = totalElements
    if (page && pageSize) {
      this.page = page
      this.pageSize = pageSize
      this.totalPages = Math.ceil(totalElements / pageSize)
    }
  }
}
